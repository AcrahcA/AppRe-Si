//! Tabla de rutas de la API. Las rutas son las mismas que en la versión de C#.
//!
//! Orden de los middlewares en un pedido (igual que en `Program.cs`):
//! traza → Swagger (si está activado) → archivos del sitio (si hay sitio) → fotos (`/uploads`) →
//! cabeceras de seguridad → CORS → (ruteo) → anti-CSRF → autenticación → autorización (rutas de alumnos)
//! → límites → handler. Lo que no llega a ninguna ruta lo resuelve `ruta::rechazar` (con el sitio, la
//! navegación de sus páginas).
//!
//! En ASP.NET el ruteo decide antes que la autorización y que las políticas de límite de cada endpoint:
//! un método que la ruta no tiene (405), un Content-Type que la acción no acepta (415) o un `{id:int}`
//! que no es un número (404), en ese orden, responden igual con o sin sesión. Por eso la sesión y esos
//! límites se aplican a cada método (`MethodRouter::route_layer`, que no envuelve al 405) y no a la ruta
//! entera.
//!
//! Tamaño máximo de un pedido: 30.000.000 bytes, el `MaxRequestBodySize` de Kestrel (la foto de una
//! entrega tiene uno menor, como su `[RequestSizeLimit]`).

use std::path::Path;
use std::sync::Arc;

use axum::Router;
use axum::extract::DefaultBodyLimit;
use axum::middleware::{from_fn, from_fn_with_state, map_response};
use axum::routing::{MethodRouter, delete, get, post, put};
use tower_http::trace::TraceLayer;

use crate::estado::EstadoApp;
use crate::handlers;
use crate::middleware::{self, autenticacion, csrf, limite, ruta};
use crate::utils::json::LIMITE_CUERPO;

pub fn crear_router(mut estado: EstadoApp) -> Router {
    // El sitio web se sirve si su carpeta tiene `index.html` al arrancar (`HayCarpeta` en C#).
    let carpeta = &estado.config.sitio;
    estado.sitio = Path::new(carpeta)
        .join("index.html")
        .is_file()
        .then(|| Arc::new(carpeta.clone()));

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
    .route_layer(from_fn_with_state(estado.clone(), ruta::solo_formulario));

    // La vista previa de la cámara: cuadros chicos, con su propio límite (la IA se consulta en cada uno).
    let previsualizar = de_alumno(
        post(handlers::entregas::previsualizar)
            .route_layer(DefaultBodyLimit::max(
                handlers::entregas::LIMITE_PEDIDO_PREVIA,
            ))
            .route_layer(from_fn_with_state(estado.clone(), limite::previa)),
    )
    .route_layer(from_fn_with_state(estado.clone(), ruta::solo_formulario));

    // Los `{x:int}` de las rutas: 404 antes de pedir la sesión, pero después del 405 (y del 415).
    let enteros = |metodos: MethodRouter<EstadoApp>| {
        metodos.route_layer(from_fn_with_state(estado.clone(), ruta::parametros_enteros))
    };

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
        .route("/api/entregas/previsualizar", previsualizar)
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
                .route_layer(from_fn_with_state(estado.clone(), ruta::solo_formulario)),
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

    // Panel de administración: como las de alumnos, primero la sesión (401/403) y después el límite.
    let de_admin = |metodos: MethodRouter<EstadoApp>| {
        metodos
            .route_layer(from_fn_with_state(estado.clone(), limite::general))
            .route_layer(from_fn(autenticacion::solo_admins))
    };
    use handlers::admin;
    let panel = Router::new()
        .route(
            "/api/admin/estadisticas",
            de_admin(get(admin::estadisticas)),
        )
        .route(
            "/api/admin/escuelas",
            de_admin(get(admin::escuelas).post(admin::crear_escuela)),
        )
        .route(
            "/api/admin/escuelas/{id}",
            enteros(de_admin(
                get(admin::escuela)
                    .put(admin::editar_escuela)
                    .delete(admin::borrar_escuela),
            )),
        )
        .route(
            "/api/admin/escuelas/{id}/cursos",
            enteros(de_admin(post(admin::crear_curso))),
        )
        .route(
            "/api/admin/cursos/{id}",
            enteros(de_admin(delete(admin::borrar_curso))),
        )
        .route(
            "/api/admin/escuelas/{id}/recreos",
            enteros(de_admin(post(admin::crear_recreo))),
        )
        .route(
            "/api/admin/recreos/{id}",
            enteros(de_admin(
                put(admin::editar_recreo).delete(admin::borrar_recreo),
            )),
        )
        .route(
            "/api/admin/tachos",
            de_admin(get(admin::tachos).post(admin::crear_tacho)),
        )
        .route(
            "/api/admin/tachos/{id}",
            enteros(de_admin(
                put(admin::editar_tacho).delete(admin::borrar_tacho),
            )),
        )
        .route(
            "/api/admin/tachos/{id}/regenerar",
            enteros(de_admin(post(admin::regenerar_tacho))),
        )
        .route("/api/admin/estudiantes", de_admin(get(admin::estudiantes)))
        .route(
            "/api/admin/estudiantes/{id}/activo",
            enteros(de_admin(put(admin::activar_estudiante))),
        )
        .route(
            "/api/admin/estudiantes/{id}/password",
            enteros(de_admin(put(admin::cambiar_password))),
        )
        .route("/api/admin/entregas", de_admin(get(admin::entregas)))
        .route(
            "/api/admin/avatares",
            de_admin(get(admin::avatares).post(admin::crear_avatar)),
        )
        .route(
            "/api/admin/avatares/{id}",
            enteros(de_admin(put(admin::editar_avatar))),
        )
        .route("/api/admin/grupos", de_admin(get(admin::grupos)))
        .route(
            "/api/admin/grupos/{id}",
            enteros(de_admin(delete(admin::borrar_grupo))),
        )
        .route(
            "/api/admin/hora-servidor",
            de_admin(get(admin::hora_servidor)),
        );

    // Sin límites, como `[DisableRateLimiting]` en C#.
    let mut rutas = Router::new()
        .route("/api/auth/admin/sesion", get(handlers::auth::sesion_admin))
        .route(
            "/api/auth/admin/logout",
            post(handlers::auth::cerrar_sesion_admin),
        )
        .merge(limitadas)
        .merge(alumnos)
        .merge(panel)
        // El perfil de iOS: una acción de MVC más (límite general, sin sesión), sólo con GET.
        .route(
            "/instalar/ReSi.mobileconfig",
            get(handlers::instalar::perfil_ios)
                .route_layer(from_fn_with_state(estado.clone(), limite::general))
                .route_layer(from_fn_with_state(estado.clone(), ruta::sin_head)),
        );

    if estado.sitio.is_some() {
        // Verificación de la app de Android: sin límite, como `DisableRateLimiting` en C#.
        rutas = rutas.route(
            "/.well-known/assetlinks.json",
            get(handlers::sitio::assetlinks)
                .route_layer(from_fn_with_state(estado.clone(), ruta::sin_head)),
        );
    }

    // Lo que no llega a ninguna ruta (otra ruta, otro método): ver `ruta::rechazar`.
    let cors = middleware::cors::capa(&estado.config.cors_origenes);
    let interno = rutas
        .method_not_allowed_fallback(ruta::metodo_no_permitido)
        .fallback(ruta::sin_ruta)
        .layer(DefaultBodyLimit::max(LIMITE_CUERPO))
        .layer(from_fn_with_state(
            estado.clone(),
            autenticacion::autenticar,
        ))
        .layer(from_fn(csrf::proteger))
        .with_state(estado.clone());

    // CORS corre antes del ruteo, como en ASP.NET: el preflight se responde sin pasar por las rutas
    // (si no, axum le agrega la cabecera `Allow` del método que falta).
    let externo = Router::new()
        .fallback_service(interno)
        // Por fuera del ruteo interno: axum agrega `Allow` a toda respuesta de la ruta que no
        // acepta el método, después de las capas de cada ruta.
        .layer(map_response(ruta::allow_solo_en_405))
        .layer(from_fn(middleware::cors::restaurar_options))
        .layer(cors)
        .layer(from_fn_with_state(
            estado.config.cors_origenes.len() > 1,
            middleware::cors::preflight_sin_contenido,
        ));

    // Las cabeceras de seguridad van por fuera de CORS: también salen en la respuesta del preflight.
    let mut app = middleware::cabeceras::aplicar(externo);

    // Los archivos y Swagger van antes que todo lo demás, como `UseSwagger`, `UseSwaggerUI` y los dos
    // `UseStaticFiles` de C#: sin las cabeceras de seguridad generales, sin CORS y sin límites.
    app = app.layer(from_fn_with_state(
        estado.clone(),
        handlers::sitio::archivos_subidos,
    ));
    if estado.sitio.is_some() {
        app = app.layer(from_fn_with_state(
            estado.clone(),
            handlers::sitio::archivos_del_sitio,
        ));
    }
    if estado.config.swagger {
        app = app.layer(from_fn(handlers::swagger::servir));
    }
    app.layer(from_fn(ruta::ruta_invalida))
        .layer(TraceLayer::new_for_http())
}
