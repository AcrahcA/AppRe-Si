//! Reglas que en ASP.NET resuelve el ruteo, antes de la autenticación (por eso responden igual con o
//! sin sesión, y sin cuerpo). En ASP.NET van en este orden:
//! 1. un método que la ruta no tiene: 405 (aunque los parámetros no sean números);
//! 2. una acción que recibe un archivo (`IFormFile`) sólo acepta `multipart/form-data`: con otro
//!    Content-Type responde 415 (`[ApiController]` le infiere `[Consumes]`). Sin Content-Type sí pasa (y
//!    después falta el archivo);
//! 3. una ruta con parámetros `{x:int}` no existe si alguno no es un número entero: 404 (en esta API todos
//!    los parámetros de ruta son enteros: `{id}`, `{avatarId}`, `{estudianteId}`).
//!
//! Ninguno de esos pedidos llega a un endpoint, así que pasan por el límite general (el `GlobalLimiter`
//! de ASP.NET), igual que una ruta que no existe. Con el sitio web (ver `handlers::sitio`) cambia todo:
//! su `MapFallback` acepta cualquier método y cualquier ruta, así que el ruteo ya no responde 405 ni 415.
//! Si la ruta no parece un archivo, el pedido lo toma la navegación del sitio (404 en las rutas de la API,
//! sin límite); si parece un archivo (`logo.png`, `1.5`), no hay endpoint: límite general y 404.

use axum::extract::rejection::RawPathParamsRejection;
use axum::extract::{RawPathParams, Request, State};
use axum::http::header::{ALLOW, CONNECTION, CONTENT_TYPE};
use axum::http::{HeaderValue, Method, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

use crate::errors::ErrorApi;
use crate::estado::EstadoApp;
use crate::handlers::sitio;
use crate::middleware::limite;
use crate::utils::formulario::es_formulario_multipart;
use crate::utils::ruta_web::{decodificada, parece_archivo};

/// Por qué ningún endpoint acepta el pedido.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Rechazo {
    /// La ruta no existe (o un `{x:int}` no es un número): 404.
    Ruta,
    /// La ruta no tiene ese método: 405 (axum agrega la cabecera `Allow`).
    Metodo,
    /// La acción sólo acepta formularios: 415.
    TipoDeContenido,
}

/// Lo que hace ASP.NET con un pedido que no llega a ningún endpoint de la API (ver arriba).
pub async fn rechazar(app: &EstadoApp, req: Request, rechazo: Rechazo) -> Response {
    let (partes, _) = req.into_parts();
    if let Some(raiz) = app.sitio.as_deref() {
        let ruta = sitio::ruta_de(&partes.uri);
        if !parece_archivo(&ruta) {
            return sitio::navegar(raiz, &partes.method, &partes.headers, &ruta).await;
        }
    }
    let clave = limite::clave_por_usuario(&partes.headers, &partes.extensions);
    if !app.limites.general.permitir(&clave) {
        return ErrorApi::DemasiadosIntentos.into_response();
    }
    let estado = match rechazo {
        _ if app.sitio.is_some() => StatusCode::NOT_FOUND,
        Rechazo::Ruta => StatusCode::NOT_FOUND,
        Rechazo::Metodo => StatusCode::METHOD_NOT_ALLOWED,
        Rechazo::TipoDeContenido => StatusCode::UNSUPPORTED_MEDIA_TYPE,
    };
    estado.into_response()
}

/// Una ruta que no existe (el `fallback` del router).
pub async fn sin_ruta(State(app): State<EstadoApp>, req: Request) -> Response {
    rechazar(&app, req, Rechazo::Ruta).await
}

/// Una ruta que existe, con un método que no tiene (el `method_not_allowed_fallback` del router).
pub async fn metodo_no_permitido(State(app): State<EstadoApp>, req: Request) -> Response {
    rechazar(&app, req, Rechazo::Metodo).await
}

/// Para las rutas que no son de la API y sólo aceptan `GET`: en ASP.NET `HEAD` no llega a un `[HttpGet]`
/// ni a un `MapGet` (axum, en cambio, lo atiende con el handler de `GET`).
/// Una ruta con un carácter nulo (`%00`): Kestrel la rechaza con 400 antes de llegar a la aplicación,
/// sin cuerpo, sin las cabeceras de la aplicación y cerrando la conexión. Va por fuera de todo.
pub async fn ruta_invalida(req: Request, next: Next) -> Response {
    if decodificada(req.uri().path()).is_none() {
        return (
            StatusCode::BAD_REQUEST,
            [(CONNECTION, HeaderValue::from_static("close"))],
        )
            .into_response();
    }
    next.run(req).await
}

pub async fn sin_head(State(app): State<EstadoApp>, req: Request, next: Next) -> Response {
    if req.method() != Method::HEAD {
        return next.run(req).await;
    }
    let mut respuesta = rechazar(&app, req, Rechazo::Metodo).await;
    if respuesta.status() == StatusCode::METHOD_NOT_ALLOWED {
        respuesta
            .headers_mut()
            .insert(ALLOW, HeaderValue::from_static("GET"));
    }
    respuesta
}

/// axum agrega `Allow` a todo lo que responde `metodo_no_permitido`; sólo corresponde en un 405.
pub async fn allow_solo_en_405(mut respuesta: Response) -> Response {
    if respuesta.status() != StatusCode::METHOD_NOT_ALLOWED {
        respuesta.headers_mut().remove(ALLOW);
    }
    respuesta
}

/// Los `{x:int}` de las rutas de C#. Va como `route_layer` de cada método (el 405 gana) y por dentro de
/// `solo_formulario` (el 415 también gana).
pub async fn parametros_enteros(
    State(app): State<EstadoApp>,
    parametros: Result<RawPathParams, RawPathParamsRejection>,
    req: Request,
    next: Next,
) -> Response {
    let valido = parametros.is_ok_and(|p| {
        p.iter()
            .all(|(_, valor)| entero_como_dotnet(valor).is_some())
    });
    if !valido {
        return rechazar(&app, req, Rechazo::Ruta).await;
    }
    next.run(req).await
}

/// El `[Consumes("multipart/form-data")]` de una acción con `IFormFile`.
pub async fn solo_formulario(State(app): State<EstadoApp>, req: Request, next: Next) -> Response {
    let aceptado = req
        .headers()
        .get(CONTENT_TYPE)
        .is_none_or(|valor| valor.to_str().is_ok_and(es_formulario_multipart));
    if !aceptado {
        return rechazar(&app, req, Rechazo::TipoDeContenido).await;
    }
    next.run(req).await
}

/// Un parámetro entero de la ruta en el handler (la capa `parametros_enteros` ya lo revisó antes de pedir
/// la sesión): si no es un número entero, la ruta no existe (404 sin cuerpo).
pub fn id_de_ruta(texto: &str) -> Result<i32, ErrorApi> {
    entero_como_dotnet(texto).ok_or(ErrorApi::RutaInexistente)
}

/// Como `int.TryParse` con `NumberStyles.Integer`: admite espacios alrededor y un signo.
pub fn entero_como_dotnet(texto: &str) -> Option<i32> {
    texto
        .trim_matches(|c| matches!(c, '\t'..='\r' | ' '))
        .parse()
        .ok()
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn el_id_de_la_ruta_se_lee_como_en_dotnet() {
        assert_eq!(entero_como_dotnet("42"), Some(42));
        assert_eq!(entero_como_dotnet("+7"), Some(7));
        assert_eq!(entero_como_dotnet("-3"), Some(-3));
        assert_eq!(entero_como_dotnet(" 5 "), Some(5));
        assert_eq!(entero_como_dotnet("007"), Some(7));
        assert_eq!(entero_como_dotnet("abc"), None);
        assert_eq!(entero_como_dotnet("1.5"), None);
        assert_eq!(entero_como_dotnet("99999999999"), None);
        assert_eq!(entero_como_dotnet(""), None);
    }
}
