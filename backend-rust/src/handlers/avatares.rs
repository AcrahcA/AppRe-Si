//! `/api/avatares`: la colección del alumno, invertir XP del banco, elegir el avatar activo y desbloquear
//! avatares nuevos. Sólo alumnos: sin sesión responde 401 y con sesión de administrador 403.

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;

use crate::dtos::avatares::{ColeccionDto, DesbloqueoDto, InversionDto, SolicitudInversion};
use crate::errors::Resultado;
use crate::estado::EstadoApp;
use crate::middleware::autenticacion::AuthEstudiante;
use crate::middleware::ruta::id_de_ruta;
use crate::services;
use crate::utils::json::JsonSolicitud;

/// La colección del alumno (con su progreso), el banco de XP y los avatares que le faltan.
#[utoipa::path(
    get,
    path = "/api/avatares",
    tag = "Avatares",
    responses(
        (status = 200, description = "Colección, banco de XP y avatares bloqueados", body = ColeccionDto),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn coleccion(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
) -> Resultado<Json<ColeccionDto>> {
    services::avatares::coleccion(&app, sesion.id)
        .await
        .map(Json)
}

/// Invierte XP del banco en un avatar de la colección (puede subirlo de nivel y de etapa).
#[utoipa::path(
    post,
    path = "/api/avatares/{id}/invertir",
    tag = "Avatares",
    params(("id" = i32, Path, description = "Id del avatar en la colección del alumno")),
    request_body = SolicitudInversion,
    responses(
        (status = 200, description = "Resultado, avatar actualizado y banco de XP", body = InversionDto),
        (status = 400, description = "XP fuera de rango, más de la que hay en el banco o avatar completo"),
        (status = 404, description = "El avatar no es de la colección del alumno"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn invertir(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Path(id): Path<String>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudInversion>,
) -> Resultado<Json<InversionDto>> {
    let id = id_de_ruta(&id)?;
    services::avatares::invertir(&app, sesion.id, id, solicitud.xp)
        .await
        .map(Json)
}

/// Elige el avatar activo (el que se muestra en el perfil).
#[utoipa::path(
    post,
    path = "/api/avatares/{id}/activar",
    tag = "Avatares",
    params(("id" = i32, Path, description = "Id del avatar en la colección del alumno")),
    responses(
        (status = 204, description = "Avatar activo cambiado"),
        (status = 404, description = "El avatar no es de la colección del alumno"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn activar(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Path(id): Path<String>,
) -> Resultado<StatusCode> {
    let id = id_de_ruta(&id)?;
    services::avatares::activar(&app, sesion.id, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Desbloquea un avatar del catálogo pagando su costo con XP del banco.
#[utoipa::path(
    post,
    path = "/api/avatares/desbloquear/{avatarId}",
    tag = "Avatares",
    params(("avatarId" = i32, Path, description = "Id del avatar del catálogo")),
    responses(
        (status = 200, description = "Banco de XP que queda", body = DesbloqueoDto),
        (status = 400, description = "No alcanza la XP del banco"),
        (status = 404, description = "El avatar no existe o no está activo"),
        (status = 409, description = "El alumno ya tiene ese avatar"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn desbloquear(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Path(avatar_id): Path<String>,
) -> Resultado<Json<DesbloqueoDto>> {
    let avatar_id = id_de_ruta(&avatar_id)?;
    services::avatares::desbloquear(&app, sesion.id, avatar_id)
        .await
        .map(Json)
}
