//! CORS: sólo los orígenes de CORS_ORIGINS, con cualquier cabecera y método, respondiendo igual que
//! `AllowAnyHeader().AllowAnyMethod()` de ASP.NET: en el preflight devuelve el método y las cabeceras que
//! pidió el navegador (no `*`) y responde 204.

use axum::extract::Request;
use axum::extract::State;
use axum::http::header::{
    ACCESS_CONTROL_ALLOW_ORIGIN, ACCESS_CONTROL_REQUEST_METHOD, ORIGIN, VARY,
};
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
///
/// Además, tower-http toma por preflight a todo OPTIONS y lo contesta sin llegar a las rutas; ASP.NET
/// sólo al que trae las dos cabeceras: el resto sigue como un pedido común (405 en una ruta que no lo
/// acepta, 404 si no existe o con el sitio web) y lleva las cabeceras de CORS de un pedido común.
/// Para que tower-http no lo vea como OPTIONS, el método viaja disfrazado hasta
/// [`restaurar_options`], que va por dentro de la capa de CORS.
///
/// Y la cabecera `Vary`: tower-http pone `origin, access-control-request-method,
/// access-control-request-headers` en toda respuesta; ASP.NET pone sólo `Vary: Origin`, y sólo
/// cuando el origen está permitido y hay más de un origen configurado (`varios_origenes`).
pub async fn preflight_sin_contenido(
    State(varios_origenes): State<bool>,
    mut req: Request,
    next: Next,
) -> Response {
    let es_preflight = req.method() == Method::OPTIONS
        && req.headers().contains_key(ORIGIN)
        && req.headers().contains_key(ACCESS_CONTROL_REQUEST_METHOD);
    if req.method() == Method::OPTIONS && !es_preflight {
        *req.method_mut() = Method::from_bytes(METODO_DISFRAZADO).unwrap_or(Method::OPTIONS);
        req.extensions_mut().insert(OptionsComun);
    }
    let mut respuesta = next.run(req).await;
    if es_preflight && respuesta.status() == StatusCode::OK {
        *respuesta.status_mut() = StatusCode::NO_CONTENT;
    }
    let cabeceras = respuesta.headers_mut();
    cabeceras.remove(VARY);
    if varios_origenes && cabeceras.contains_key(ACCESS_CONTROL_ALLOW_ORIGIN) {
        cabeceras.insert(VARY, HeaderValue::from_static("Origin"));
    }
    respuesta
}

/// Vuelve a poner OPTIONS en el pedido que [`preflight_sin_contenido`] disfrazó.
pub async fn restaurar_options(mut req: Request, next: Next) -> Response {
    if req.extensions_mut().remove::<OptionsComun>().is_some() {
        *req.method_mut() = Method::OPTIONS;
    }
    next.run(req).await
}

/// Marca de un OPTIONS que no es preflight (ver [`preflight_sin_contenido`]).
#[derive(Clone, Copy)]
struct OptionsComun;

const METODO_DISFRAZADO: &[u8] = b"OPTIONS-SIN-PREFLIGHT";
