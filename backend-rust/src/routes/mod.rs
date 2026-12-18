//! Tabla de rutas de la API. Las rutas son las mismas que en la versión de C#.
//!
//! Orden de los middlewares en un pedido (igual que en `Program.cs`):
//! traza → cabeceras de seguridad → CORS → (ruteo) → anti-CSRF → autenticación → autorización
//! (rutas de alumnos) → límites → handler.

use axum::Router;
use axum::http::StatusCode;
use axum::middleware::{from_fn, from_fn_with_state};
use axum::routing::{get, post, put};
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
        .route("/api/public/escuelas", get(handlers::publico::escuelas))
        .route("/api/public/avatares", get(handlers::publico::avatares))
        .merge(acceso)
        .route_layer(from_fn_with_state(estado.clone(), limite::general));

    // Rutas de alumnos: primero se exige la sesión (401/403) y después el límite general, como en
    // ASP.NET, donde la autorización corre antes que el limitador.
    let alumnos = Router::new()
        .route("/api/me", get(handlers::estudiantes::perfil))
        .route("/api/me/dashboard", get(handlers::estudiantes::dashboard))
        .route("/api/me/push-token", put(handlers::estudiantes::push_token))
        .route("/api/me/tema", put(handlers::estudiantes::tema))
        .route_layer(from_fn_with_state(estado.clone(), limite::general))
        .route_layer(from_fn(autenticacion::solo_estudiantes));

    // Sin límites, como `[DisableRateLimiting]` en C#.
    let mut rutas = Router::new()
        .route("/api/auth/admin/sesion", get(handlers::auth::sesion_admin))
        .route(
            "/api/auth/admin/logout",
            post(handlers::auth::cerrar_sesion_admin),
        )
        .merge(limitadas)
        .merge(alumnos);

    if estado.config.swagger {
        rutas = rutas.route("/swagger/v1/swagger.json", get(docs::documento));
    }

    // Rutas que no existen: 404 sin cuerpo, como en C#.
    let cors = middleware::cors::capa(&estado.config.cors_origenes);
    let interno = rutas
        .fallback(|| async { StatusCode::NOT_FOUND })
        .layer(from_fn_with_state(
            estado.clone(),
            autenticacion::autenticar,
        ))
        .layer(from_fn(csrf::proteger))
        .with_state(estado);

    // CORS corre antes del ruteo, como en ASP.NET: el preflight se responde sin pasar por las rutas
    // (si no, axum le agrega la cabecera `Allow` del método que falta).
    let externo = Router::new()
        .fallback_service(interno)
        .layer(cors)
        .layer(from_fn(middleware::cors::preflight_sin_contenido));

    // Las cabeceras de seguridad van por fuera de CORS: también salen en la respuesta del preflight.
    middleware::cabeceras::aplicar(externo).layer(TraceLayer::new_for_http())
}
