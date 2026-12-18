//! CORS: sólo los orígenes de CORS_ORIGINS, con cualquier cabecera y método, respondiendo igual que
//! `AllowAnyHeader().AllowAnyMethod()` de ASP.NET: en el preflight devuelve el método y las cabeceras que
//! pidió el navegador (no `*`) y responde 204.

use axum::extract::Request;
use axum::http::header::{ACCESS_CONTROL_REQUEST_METHOD, ORIGIN};
use axum::http::{HeaderValue, Method, StatusCode};
use axum::middleware::Next;
use axum::response::Response;
use tower_http::cors::{AllowHeaders, AllowMethods, CorsLayer};

pub fn capa(origenes: &[String]) -> CorsLayer {
    let permitidos: Vec<HeaderValue> = origenes
        .iter()
        .filter_map(|o| match HeaderValue::from_str(o) {
            Ok(v) => Some(v),
            Err(_) => {
                tracing::warn!(origen = %o, "origen de CORS_ORIGINS inválido, se ignora");
                None
            }
        })
        .collect();
    CorsLayer::new()
        .allow_origin(permitidos)
        .allow_methods(AllowMethods::mirror_request())
        .allow_headers(AllowHeaders::mirror_request())
}

/// ASP.NET contesta todo preflight (OPTIONS con `Origin` y `Access-Control-Request-Method`) con 204,
/// sea o no un origen permitido; tower-http contesta 200. Va por fuera de la capa de CORS.
pub async fn preflight_sin_contenido(req: Request, next: Next) -> Response {
    let es_preflight = req.method() == Method::OPTIONS
        && req.headers().contains_key(ORIGIN)
        && req.headers().contains_key(ACCESS_CONTROL_REQUEST_METHOD);
    let mut respuesta = next.run(req).await;
    if es_preflight && respuesta.status() == StatusCode::OK {
        *respuesta.status_mut() = StatusCode::NO_CONTENT;
    }
    respuesta
}
