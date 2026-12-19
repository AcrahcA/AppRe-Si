//! Swagger, sólo con `ENABLE_SWAGGER=true`, en las direcciones de Swashbuckle (`UseSwagger` y `UseSwaggerUI`
//! de C#). Como allá, va antes que todo lo demás: sin las cabeceras de seguridad generales, sin CORS y sin
//! límites.
//! - `GET`/`HEAD /swagger/v1/swagger.json`: el documento OpenAPI (otro nombre de documento: 404 sin nada);
//! - `GET /swagger` y `/swagger/`: 301 a la página de Swagger UI (`index.html`), con la misma dirección
//!   relativa que Swashbuckle;
//! - `GET`/`HEAD /swagger/<archivo>`: Swagger UI (empaquetada en el ejecutable por `utoipa-swagger-ui`).

use std::sync::{Arc, LazyLock};

use axum::body::Body;
use axum::extract::Request;
use axum::http::header::{CONTENT_LENGTH, CONTENT_TYPE, LOCATION};
use axum::http::{HeaderValue, Method, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use utoipa::OpenApi;
use utoipa_swagger_ui::{Config, Url};

use crate::docs::DocApi;
use crate::utils::tipos_mime;

/// El documento, armado una sola vez (con sangría de dos espacios, como Swashbuckle).
static DOCUMENTO: LazyLock<Vec<u8>> = LazyLock::new(|| {
    DocApi::openapi()
        .to_pretty_json()
        .unwrap_or_default()
        .into_bytes()
});

/// La configuración de Swagger UI: el documento con el nombre que le pone Swashbuckle.
static CONFIGURACION: LazyLock<Arc<Config<'static>>> =
    LazyLock::new(|| Arc::new(Config::new([Url::new("Re Sí API v1", "v1/swagger.json")])));

/// El nombre del documento si la ruta es `/swagger/{nombre}/swagger.json` (las partes fijas sin distinguir
/// mayúsculas, como el ruteo de ASP.NET).
fn documento_pedido(ruta: &str) -> Option<&str> {
    let mut partes = ruta.strip_prefix('/')?.split('/');
    let (inicio, nombre, archivo) = (partes.next()?, partes.next()?, partes.next()?);
    let es = partes.next().is_none()
        && inicio.eq_ignore_ascii_case("swagger")
        && archivo.eq_ignore_ascii_case("swagger.json")
        && !nombre.is_empty();
    es.then_some(nombre)
}

fn con_cuerpo(metodo: &Method, tipo: &'static str, contenido: Vec<u8>) -> Response {
    let largo = contenido.len();
    let cuerpo = if metodo == Method::HEAD {
        Body::empty()
    } else {
        Body::from(contenido)
    };
    let mut respuesta = Response::new(cuerpo);
    let h = respuesta.headers_mut();
    h.insert(CONTENT_TYPE, HeaderValue::from_static(tipo));
    h.insert(CONTENT_LENGTH, HeaderValue::from(largo));
    respuesta
}

/// La capa de Swagger (sólo se instala con `ENABLE_SWAGGER=true`).
pub async fn servir(req: Request, next: Next) -> Response {
    let metodo = req.method().clone();
    let ruta = req.uri().path().to_string();
    let get_o_head = metodo == Method::GET || metodo == Method::HEAD;

    if get_o_head && let Some(nombre) = documento_pedido(&ruta) {
        if nombre != "v1" {
            return StatusCode::NOT_FOUND.into_response();
        }
        return con_cuerpo(&metodo, "application/json;charset=utf-8", DOCUMENTO.clone());
    }

    if metodo == Method::GET
        && (ruta.eq_ignore_ascii_case("/swagger") || ruta.eq_ignore_ascii_case("/swagger/"))
    {
        // dirección relativa, como Swashbuckle: "/swagger" → "swagger/index.html"; "/swagger/" → "index.html"
        let destino = if ruta.ends_with('/') {
            "index.html".to_string()
        } else {
            format!("{}/index.html", &ruta[1..])
        };
        let mut respuesta = StatusCode::MOVED_PERMANENTLY.into_response();
        if let Ok(valor) = HeaderValue::try_from(destino) {
            respuesta.headers_mut().insert(LOCATION, valor);
        }
        return respuesta;
    }

    if get_o_head
        && ruta.len() > "/swagger/".len()
        && ruta.as_bytes()[.."/swagger/".len()].eq_ignore_ascii_case(b"/swagger/")
    {
        let archivo = &ruta["/swagger/".len()..];
        if let Ok(Some(encontrado)) = utoipa_swagger_ui::serve(archivo, CONFIGURACION.clone()) {
            let tipo = if archivo == "index.html" {
                "text/html;charset=utf-8"
            } else {
                tipos_mime::del_sitio(archivo).unwrap_or("application/octet-stream")
            };
            return con_cuerpo(&metodo, tipo, encontrado.bytes.into_owned());
        }
    }

    next.run(req).await
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn reconoce_la_ruta_del_documento() {
        assert_eq!(documento_pedido("/swagger/v1/swagger.json"), Some("v1"));
        assert_eq!(documento_pedido("/SWAGGER/v2/Swagger.JSON"), Some("v2"));
        assert_eq!(documento_pedido("/swagger/v1/swagger.yaml"), None);
        assert_eq!(documento_pedido("/swagger//swagger.json"), None);
        assert_eq!(documento_pedido("/swagger/v1/swagger.json/x"), None);
        assert_eq!(documento_pedido("/api/v1/swagger.json"), None);
    }
}
