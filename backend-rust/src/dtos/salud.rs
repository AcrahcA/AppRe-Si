use chrono::{DateTime, Utc};
use serde::Serialize;
use utoipa::ToSchema;

use crate::utils::fecha;

/// Respuesta de `/api/health`, idéntica a la de la API de C#.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RespuestaSalud {
    pub ok: bool,
    /// "conectada" o "sin conexión"
    pub base_de_datos: &'static str,
    #[serde(serialize_with = "fecha::serializar")]
    #[schema(value_type = String, format = DateTime)]
    pub hora: DateTime<Utc>,
}
