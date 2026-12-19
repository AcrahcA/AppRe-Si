//! Tabla de rutas de la API. Las rutas son las mismas que en la versión de C#.
//!
//! Orden de los middlewares en un pedido (igual que en `Program.cs`):
//! traza → cabeceras de seguridad → CORS → (ruteo) → anti-CSRF → autenticación → autorización
//! (rutas de alumnos) → límites → handler.
//!
//! En ASP.NET el ruteo decide antes que la autorización y que las políticas de límite de cada endpoint:
//! un método que la ruta no tiene (405), un `{id:int}` que no es un número (404) o un Content-Type que
//! la acción no acepta (415) responden igual con o sin sesión. Por eso la sesión y esos límites se
//! aplican a cada método (`MethodRouter::route_layer`, que no envuelve al 405) y no a la ruta entera.

use axum::Router;
use axum::extract::DefaultBodyLimit;
use axum::http::StatusCode;
use axum::middleware::{from_fn, from_fn_with_state};
use axum::routing::{MethodRouter, get, post, put};
use tower_http::trace::TraceLayer;

use crate::docs;
use crate::estado::EstadoApp;
use crate::handlers;
use crate::middleware::{self, autenticacion, csrf, limite, ruta};

pub fn crear_router(estado: EstadoApp) -> Router {
    // Login y registro: además del límite general, el de acceso (por IP).
    let con_limite_de_acceso = |metodos: MethodRouter<EstadoApp>| {
        metodos.route_layer(from_fn_with_state(estado.clone(), limite::acceso))
    };
    let acceso = Router::new()
        .route(
            "/api/auth/register",
            con_limite_de_acceso(post(handlers::auth::registrar)),
        )
        .route(
            "/api/auth/login",
            con_limite_de_acceso(post(handlers::auth::login)),
        )
        .route(
            "/api/auth/admin/login",
            con_limite_de_acceso(post(handlers::auth::login_admin)),
        );

    let limitadas = Router::new()
        .route("/api/health", get(handlers::salud::health))
        .route("/api/public/escuelas", get(handlers::publico::escuelas))
        .route("/api/public/avatares", get(handlers::publico::avatares))
        .merge(acceso)
        .route_layer(from_fn_with_state(estado.clone(), limite::general));

    // Rutas de alumnos: primero se exige la sesión (401/403) y después el límite general, como en
    // ASP.NET, donde la autorización corre antes que el limitador.
    let de_alumno = |metodos: MethodRouter<EstadoApp>| {
        metodos
            .route_layer(from_fn_with_state(estado.clone(), limite::general))
            .route_layer(from_fn(autenticacion::solo_estudiantes))
    };

    // La foto: sólo formularios (415 antes de pedir la sesión); además del límite general, el de
    // escaneo (6 por minuto) y el tamaño máximo del pedido.
    let subir_foto = de_alumno(
        post(handlers::entregas::crear)
            .route_layer(DefaultBodyLimit::max(
                handlers::entregas::LIMITE_PEDIDO_FOTO,
            ))
            .route_layer(from_fn_with_state(estado.clone(), limite::escaneo)),
    )
    .route_layer(from_fn(ruta::solo_formulario));

    let alumnos = Router::new()
        .route("/api/me", de_alumno(get(handlers::estudiantes::perfil)))
        .route(
            "/api/me/dashboard",
            de_alumno(get(handlers::estudiantes::dashboard)),
        )
        .route(
            "/api/me/push-token",
            de_alumno(put(handlers::estudiantes::push_token)),
        )
        .route("/api/me/tema", de_alumno(put(handlers::estudiantes::tema)))
        .route(
            "/api/recreos/estado",
            de_alumno(get(handlers::recreos::estado)),
        )
        .route(
            "/api/entregas",
            de_alumno(get(handlers::entregas::historial)).merge(subir_foto),
        )
        // `{id:int}`: con `layer` (no `route_layer`) el 404 también gana sobre el 405.
        .route(
            "/api/entregas/{id}",
            de_alumno(get(handlers::entregas::obtener)).layer(from_fn(ruta::id_entero)),
        )
        .route(
            "/api/entregas/{id}/canje",
            de_alumno(post(handlers::entregas::canjear)).layer(from_fn(ruta::id_entero)),
        );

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
