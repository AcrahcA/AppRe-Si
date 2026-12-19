//! Reglas que en ASP.NET resuelve el ruteo, antes de la autenticación (por eso responden igual con o
//! sin sesión, y sin cuerpo). En ASP.NET van en este orden:
//! 1. un método que la ruta no tiene: 405 (aunque los parámetros no sean números);
//! 2. una acción que recibe un archivo (`IFormFile`) sólo acepta `multipart/form-data`: con otro
//!    Content-Type responde 415 (`[ApiController]` le infiere `[Consumes]`). Sin Content-Type sí pasa (y
//!    después falta el archivo);
//! 3. una ruta con parámetros `{x:int}` no existe si alguno no es un número entero: 404 (en esta API todos
//!    los parámetros de ruta son enteros: `{id}`, `{avatarId}`, `{estudianteId}`).

use axum::extract::rejection::RawPathParamsRejection;
use axum::extract::{RawPathParams, Request};
use axum::http::StatusCode;
use axum::http::header::CONTENT_TYPE;
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

use crate::errors::ErrorApi;
use crate::utils::formulario::es_formulario_multipart;

/// Los `{x:int}` de las rutas de C#. Va como `route_layer` de cada método (el 405 gana) y por dentro de
/// `solo_formulario` (el 415 también gana).
pub async fn parametros_enteros(
    parametros: Result<RawPathParams, RawPathParamsRejection>,
    req: Request,
    next: Next,
) -> Response {
    let valido = parametros.is_ok_and(|p| {
        p.iter()
            .all(|(_, valor)| entero_como_dotnet(valor).is_some())
    });
    if !valido {
        return StatusCode::NOT_FOUND.into_response();
    }
    next.run(req).await
}

/// El `[Consumes("multipart/form-data")]` de una acción con `IFormFile`.
pub async fn solo_formulario(req: Request, next: Next) -> Response {
    let aceptado = req
        .headers()
        .get(CONTENT_TYPE)
        .is_none_or(|valor| valor.to_str().is_ok_and(es_formulario_multipart));
    if !aceptado {
        return StatusCode::UNSUPPORTED_MEDIA_TYPE.into_response();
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
