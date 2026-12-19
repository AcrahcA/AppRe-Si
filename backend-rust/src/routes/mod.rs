//! Tabla de rutas de la API. Las rutas son las mismas que en la versión de C#.
//!
//! Orden de los middlewares en un pedido (igual que en `Program.cs`):
//! traza → cabeceras de seguridad → CORS → (ruteo) → anti-CSRF → autenticación → autorización
//! (rutas de alumnos) → límites → handler.
//!
//! En ASP.NET el ruteo decide antes que la autorización y que las políticas de límite de cada endpoint:
//! un método que la ruta no tiene (405), un Content-Type que la acción no acepta (415) o un `{id:int}`
//! que no es un número (404), en ese orden, responden igual con o sin sesión. Por eso la sesión y esos
//! límites se aplican a cada método (`MethodRouter::route_layer`, que no envuelve al 405) y no a la ruta
//! entera.
//!
//! Tamaño máximo de un pedido: 30.000.000 bytes, el `MaxRequestBodySize` de Kestrel (la foto de una
//! entrega tiene uno menor, como su `[RequestSizeLimit]`).

use axum::Router;
use axum::extract::DefaultBodyLimit;
use axum::http::StatusCode;
use axum::middleware::{from_fn, from_fn_with_state};
use axum::routing::{MethodRouter, delete, get, post, put};
use tower_http::trace::TraceLayer;

use crate::docs;
use crate::estado::EstadoApp;
use crate::handlers;
use crate::middleware::{self, autenticacion, csrf, limite, ruta};
use crate::utils::json::LIMITE_CUERPO;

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

    // Los `{x:int}` de las rutas: 404 antes de pedir la sesión, pero después del 405 (y del 415).
    let enteros =
        |metodos: MethodRouter<EstadoApp>| metodos.route_layer(from_fn(ruta::parametros_enteros));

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
        .route(
            "/api/entregas/{id}",
            enteros(de_alumno(get(handlers::entregas::obtener))),
        )
        .route(
            "/api/entregas/{id}/canje",
            enteros(de_alumno(post(handlers::entregas::canjear))),
        )
        .route(
            "/api/avatares",
            de_alumno(get(handlers::avatares::coleccion)),
        )
        .route(
            "/api/avatares/{id}/invertir",
            enteros(de_alumno(post(handlers::avatares::invertir))),
        )
        .route(
            "/api/avatares/{id}/activar",
            enteros(de_alumno(post(handlers::avatares::activar))),
        )
        .route(
            "/api/avatares/desbloquear/{avatarId}",
            enteros(de_alumno(post(handlers::avatares::desbloquear))),
        )
        .route(
            "/api/grupos",
            de_alumno(get(handlers::grupos::mis_grupos).post(handlers::grupos::crear)),
        )
        .route(
            "/api/grupos/{id}",
            enteros(de_alumno(
                get(handlers::grupos::obtener).put(handlers::grupos::editar),
            )),
        )
        .route(
            "/api/grupos/{id}/imagen",
            // Sólo formularios: 415 antes de pedir la sesión.
            enteros(de_alumno(post(handlers::grupos::subir_imagen)))
                .route_layer(from_fn(ruta::solo_formulario)),
        )
        .route(
            "/api/grupos/{id}/permisos",
            enteros(de_alumno(put(handlers::grupos::permisos))),
        )
        .route(
            "/api/grupos/{id}/miembros",
            enteros(de_alumno(post(handlers::grupos::agregar))),
        )
        .route(
            "/api/grupos/{id}/miembros/{estudianteId}",
            enteros(de_alumno(delete(handlers::grupos::quitar))),
        )
        .route(
            "/api/grupos/{id}/miembros/{estudianteId}/rol",
            enteros(de_alumno(put(handlers::grupos::cambiar_rol))),
        )
        .route(
            "/api/grupos/{id}/mensajes",
            enteros(de_alumno(
                get(handlers::grupos::mensajes).post(handlers::grupos::enviar),
            )),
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
        .layer(DefaultBodyLimit::max(LIMITE_CUERPO))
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
