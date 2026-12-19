//! Cabeceras de las respuestas de la API: las de seguridad básicas y el Content-Type del JSON,
//! iguales a las que pone la API de C#. Como allá (el middleware las pone antes de seguir con el pedido),
//! si el handler ya puso una (las páginas del sitio ponen las suyas), queda la del handler.

use axum::Router;
use axum::http::header::CONTENT_TYPE;
use axum::http::{HeaderName, HeaderValue};
use axum::middleware::map_response;
use axum::response::Response;
use tower_http::set_header::SetResponseHeaderLayer;

use crate::errors::JsonSinCharset;

const CABECERAS: [(&str, &str); 3] = [
    ("x-content-type-options", "nosniff"),
    ("x-frame-options", "DENY"),
    ("referrer-policy", "no-referrer"),
];

/// ASP.NET responde `application/json; charset=utf-8`; algunos clientes viejos sin el charset
/// leen mal los acentos. Las respuestas marcadas con `JsonSinCharset` quedan como están.
async fn json_utf8(mut respuesta: Response) -> Response {
    let es_json = respuesta
        .headers()
        .get(CONTENT_TYPE)
        .is_some_and(|v| v.as_bytes() == b"application/json")
        && respuesta.extensions().get::<JsonSinCharset>().is_none();
    if es_json {
        respuesta.headers_mut().insert(
            CONTENT_TYPE,
            HeaderValue::from_static("application/json; charset=utf-8"),
        );
    }
    respuesta
}

pub fn aplicar<S: Clone + Send + Sync + 'static>(router: Router<S>) -> Router<S> {
    let router = router.layer(map_response(json_utf8));
    CABECERAS.iter().fold(router, |r, (nombre, valor)| {
        r.layer(SetResponseHeaderLayer::if_not_present(
            HeaderName::from_static(nombre),
            HeaderValue::from_static(valor),
        ))
    })
}
