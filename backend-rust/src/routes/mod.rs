//! Tabla de rutas de la API. Las rutas son las mismas que en la versión de C#.

use axum::Router;
use axum::http::StatusCode;
use axum::routing::get;
use tower_http::trace::TraceLayer;

use crate::docs;
use crate::estado::EstadoApp;
use crate::handlers;
use crate::middleware;

pub fn crear_router(estado: EstadoApp) -> Router {
    let mut rutas = Router::new().route("/api/health", get(handlers::salud::health));

    if estado.config.swagger {
        rutas = rutas.route("/swagger/v1/swagger.json", get(docs::documento));
    }

    // Rutas que no existen: 404 sin cuerpo, como en C#.
    let rutas = rutas.fallback(|| async { StatusCode::NOT_FOUND });

    middleware::cabeceras::aplicar(rutas)
        .layer(middleware::cors::capa(&estado.config.cors_origenes))
        .layer(TraceLayer::new_for_http())
        .with_state(estado)
}
