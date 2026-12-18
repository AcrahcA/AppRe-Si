use axum::Json;
use axum::extract::State;
use axum::http::header::SET_COOKIE;
use axum::http::{HeaderMap, StatusCode};
use axum::response::{AppendHeaders, IntoResponse, Response};
use serde_json::json;

use crate::dtos::auth::{AdministradorDto, RespuestaAuth, SolicitudLogin, SolicitudRegistro};
use crate::errors::Resultado;
use crate::estado::EstadoApp;
use crate::middleware::autenticacion::AuthAdmin;
use crate::services::{self, sesion_admin};
use crate::utils::json::JsonSolicitud;

/// Registro de un alumno. La elección del avatar inicial es permanente.
#[utoipa::path(
    post,
    path = "/api/auth/register",
    tag = "Auth",
    request_body = SolicitudRegistro,
    responses(
        (status = 200, description = "Alumno creado", body = RespuestaAuth),
        (status = 400, description = "Datos inválidos, escuela/curso o avatar inexistentes"),
        (status = 409, description = "El nombre de usuario ya está en uso"),
        (status = 429, description = "Demasiados intentos"),
    )
)]
pub async fn registrar(
    State(app): State<EstadoApp>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudRegistro>,
) -> Resultado<Json<RespuestaAuth>> {
    services::auth::registrar(&app, solicitud).await.map(Json)
}

/// Inicio de sesión de un alumno.
#[utoipa::path(
    post,
    path = "/api/auth/login",
    tag = "Auth",
    request_body = SolicitudLogin,
    responses(
        (status = 200, description = "Sesión iniciada", body = RespuestaAuth),
        (status = 401, description = "Usuario o contraseña incorrectos"),
        (status = 429, description = "Demasiados intentos"),
    )
)]
pub async fn login(
    State(app): State<EstadoApp>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudLogin>,
) -> Resultado<Json<RespuestaAuth>> {
    services::auth::login(&app, solicitud).await.map(Json)
}

/// Inicio de sesión del panel. El token va sólo en una cookie HttpOnly.
#[utoipa::path(
    post,
    path = "/api/auth/admin/login",
    tag = "Auth",
    request_body = SolicitudLogin,
    responses(
        (status = 200, description = "Sesión iniciada (cookie resi_admin)", body = RespuestaAuth),
        (status = 401, description = "Usuario o contraseña incorrectos"),
        (status = 429, description = "Demasiados intentos"),
    )
)]
pub async fn login_admin(
    State(app): State<EstadoApp>,
    cabeceras: HeaderMap,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudLogin>,
) -> Resultado<Response> {
    let (respuesta, token) = services::auth::login_admin(&app, solicitud).await?;
    let cookie = sesion_admin::cookie_abrir(sesion_admin::es_https(&cabeceras), &token);
    Ok((AppendHeaders([(SET_COOKIE, cookie)]), Json(respuesta)).into_response())
}

/// ¿Hay una sesión de administrador abierta? (el panel lo consulta al cargar).
#[utoipa::path(
    get,
    path = "/api/auth/admin/sesion",
    tag = "Auth",
    responses(
        (status = 200, description = "Sesión abierta", body = AdministradorDto),
        (status = 401, description = "Sin sesión o sesión inválida"),
        (status = 403, description = "La sesión no es de administrador"),
    )
)]
pub async fn sesion_admin(
    State(app): State<EstadoApp>,
    AuthAdmin(sesion): AuthAdmin,
) -> Resultado<Response> {
    Ok(match services::auth::datos_admin(&app, sesion.id).await? {
        Some(admin) => Json(admin).into_response(),
        None => (
            StatusCode::UNAUTHORIZED,
            AppendHeaders(sesion_admin::cookies_cerrar().map(|c| (SET_COOKIE, c))),
            Json(json!({ "mensaje": "La sesión no es válida" })),
        )
            .into_response(),
    })
}

/// Cierra la sesión del panel (borra la cookie).
#[utoipa::path(
    post,
    path = "/api/auth/admin/logout",
    tag = "Auth",
    responses((status = 204, description = "Sesión cerrada"))
)]
pub async fn cerrar_sesion_admin() -> impl IntoResponse {
    (
        StatusCode::NO_CONTENT,
        AppendHeaders(sesion_admin::cookies_cerrar().map(|c| (SET_COOKIE, c))),
    )
}
