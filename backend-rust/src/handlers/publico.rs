//! `/api/public`: datos públicos necesarios para el registro (sin sesión).

use axum::Json;
use axum::extract::State;

use crate::dtos::avatares::AvatarDto;
use crate::dtos::publico::EscuelaPublicaDto;
use crate::errors::Resultado;
use crate::estado::EstadoApp;
use crate::services;

/// Escuelas activas con sus cursos.
#[utoipa::path(
    get,
    path = "/api/public/escuelas",
    tag = "Public",
    responses(
        (status = 200, description = "Escuelas activas por nombre", body = Vec<EscuelaPublicaDto>),
        (status = 429, description = "Demasiados pedidos"),
    )
)]
pub async fn escuelas(State(app): State<EstadoApp>) -> Resultado<Json<Vec<EscuelaPublicaDto>>> {
    services::publico::escuelas(&app).await.map(Json)
}

/// Avatares que se pueden elegir al registrarse.
#[utoipa::path(
    get,
    path = "/api/public/avatares",
    tag = "Public",
    responses(
        (status = 200, description = "Avatares activos por id", body = Vec<AvatarDto>),
        (status = 429, description = "Demasiados pedidos"),
    )
)]
pub async fn avatares(State(app): State<EstadoApp>) -> Resultado<Json<Vec<AvatarDto>>> {
    services::publico::avatares(&app).await.map(Json)
}
