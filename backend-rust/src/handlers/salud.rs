use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;

use crate::dtos::salud::RespuestaSalud;
use crate::estado::EstadoApp;
use crate::services;

/// Estado de la API y de la base de datos.
#[utoipa::path(
    get,
    path = "/api/health",
    tag = "Public",
    responses(
        (status = 200, description = "La API y la base funcionan", body = RespuestaSalud),
        (status = 503, description = "La base de datos no responde", body = RespuestaSalud),
    )
)]
pub async fn health(State(app): State<EstadoApp>) -> (StatusCode, Json<RespuestaSalud>) {
    let respuesta = services::salud::estado(&app.pool).await;
    let codigo = if respuesta.ok {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };
    (codigo, Json(respuesta))
}
