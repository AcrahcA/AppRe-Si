//! CORS: sólo los orígenes de CORS_ORIGINS, con cualquier cabecera y método (igual que en C#).

use axum::http::HeaderValue;
use tower_http::cors::{Any, CorsLayer};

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
        .allow_methods(Any)
        .allow_headers(Any)
}
