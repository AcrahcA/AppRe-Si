//! `/api/me`: datos del alumno con sesión. Sin sesión responde 401 y con sesión de administrador 403,
//! antes de leer el cuerpo del pedido (igual que `[Authorize(Roles = "Estudiante")]` en C#).

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;

use crate::dtos::estudiante::{DashboardDto, EstudianteDto, SolicitudPushToken, SolicitudTema};
use crate::errors::Resultado;
use crate::estado::EstadoApp;
use crate::middleware::autenticacion::AuthEstudiante;
use crate::services;
use crate::utils::json::JsonSolicitud;

/// Perfil del alumno.
#[utoipa::path(
    get,
    path = "/api/me",
    tag = "Estudiantes",
    responses(
        (status = 200, description = "Datos del alumno", body = EstudianteDto),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn perfil(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
) -> Resultado<Json<EstudianteDto>> {
    services::estudiantes::perfil(&app, sesion.id)
        .await
        .map(Json)
}

/// Datos de la pantalla de inicio.
#[utoipa::path(
    get,
    path = "/api/me/dashboard",
    tag = "Estudiantes",
    responses(
        (status = 200, description = "Pantalla de inicio", body = DashboardDto),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn dashboard(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
) -> Resultado<Json<DashboardDto>> {
    services::estudiantes::dashboard(&app, sesion.id)
        .await
        .map(Json)
}

/// Guarda el token de notificaciones push (Expo) del dispositivo.
#[utoipa::path(
    put,
    path = "/api/me/push-token",
    tag = "Estudiantes",
    request_body = SolicitudPushToken,
    responses(
        (status = 204, description = "Guardado"),
        (status = 400, description = "Falta el token"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn push_token(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudPushToken>,
) -> Resultado<StatusCode> {
    services::estudiantes::guardar_push_token(&app, sesion.id, &solicitud.token).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Guarda el tema preferido de la app: claro, oscuro o sistema.
#[utoipa::path(
    put,
    path = "/api/me/tema",
    tag = "Estudiantes",
    request_body = SolicitudTema,
    responses(
        (status = 204, description = "Guardado"),
        (status = 400, description = "Tema inválido"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn tema(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudTema>,
) -> Resultado<StatusCode> {
    services::estudiantes::guardar_tema(&app, sesion.id, &solicitud.tema).await?;
    Ok(StatusCode::NO_CONTENT)
}
