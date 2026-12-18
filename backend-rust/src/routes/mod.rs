//! Tabla de rutas de la API. Las rutas son las mismas que en la versión de C#.
//!
//! Orden de los middlewares en un pedido (igual que en `Program.cs`):
//! traza → CORS → cabeceras de seguridad → anti-CSRF → autenticación → límites → handler.

use axum::Router;
use axum::http::StatusCode;
use axum::middleware::{from_fn, from_fn_with_state};
use axum::routing::{get, post};
use tower_http::trace::TraceLayer;

use crate::docs;
use crate::estado::EstadoApp;
use crate::handlers;
use crate::middleware::{self, autenticacion, csrf, limite};

pub fn crear_router(estado: EstadoApp) -> Router {
    // Login y registro: además del límite general, el de acceso (por IP).
    let acceso = Router::new()
        .route("/api/auth/register", post(handlers::auth::registrar))
        .route("/api/auth/login", post(handlers::auth::login))
        .route("/api/auth/admin/login", post(handlers::auth::login_admin))
        .route_layer(from_fn_with_state(estado.clone(), limite::acceso));

    let limitadas = Router::new()
        .route("/api/health", get(handlers::salud::health))
        .merge(acceso)
        .route_layer(from_fn_with_state(estado.clone(), limite::general));

    // Sin límites, como `[DisableRateLimiting]` en C#.
    let mut rutas = Router::new()
        .route("/api/auth/admin/sesion", get(handlers::auth::sesion_admin))
        .route(
            "/api/auth/admin/logout",
            post(handlers::auth::cerrar_sesion_admin),
        )
        .merge(limitadas);

    if estado.config.swagger {
        rutas = rutas.route("/swagger/v1/swagger.json", get(docs::documento));
    }

    // Rutas que no existen: 404 sin cuerpo, como en C#.
    let rutas = rutas
        .fallback(|| async { StatusCode::NOT_FOUND })
        .layer(from_fn_with_state(
            estado.clone(),
            autenticacion::autenticar,
        ))
        .layer(from_fn(csrf::proteger));

    middleware::cabeceras::aplicar(rutas)
        .layer(middleware::cors::capa(&estado.config.cors_origenes))
        .layer(TraceLayer::new_for_http())
        .with_state(estado)
}
