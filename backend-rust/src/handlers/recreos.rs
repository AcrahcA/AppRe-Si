//! `/api/recreos`: si la cámara de reciclaje está habilitada (recreo en curso) según la hora del servidor.

use axum::Json;
use axum::extract::State;

use crate::dtos::recreos::EstadoRecreo;
use crate::errors::Resultado;
use crate::estado::EstadoApp;
use crate::middleware::autenticacion::AuthEstudiante;
use crate::services;

/// Estado del recreo de la escuela y el turno del alumno.
#[utoipa::path(
    get,
    path = "/api/recreos/estado",
    tag = "Recreos",
    responses(
        (status = 200, description = "Estado del recreo", body = EstadoRecreo),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn estado(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
) -> Resultado<Json<EstadoRecreo>> {
    services::recreos::estado_de_alumno(&app, sesion.id)
        .await
        .map(Json)
}
