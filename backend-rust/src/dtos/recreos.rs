//! Estado del recreo (records `RecreoInfo` y `EstadoRecreo` de `RecreoService.cs`).

use chrono::{NaiveDateTime, NaiveTime};
use serde::Serialize;
use utoipa::ToSchema;

use crate::models::{ModalidadRecreo, Recreo, Turno};
use crate::utils::fecha;

/// Datos de un recreo. Las horas salen como las escribe .NET (`10:30:00`).
#[derive(Debug, Clone, PartialEq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RecreoInfo {
    pub id: i32,
    pub nombre: String,
    pub turno: Turno,
    pub modalidad: ModalidadRecreo,
    #[serde(serialize_with = "fecha::serializar_hora")]
    #[schema(value_type = String, example = "10:30:00")]
    pub hora_inicio: NaiveTime,
    #[serde(serialize_with = "fecha::serializar_hora")]
    #[schema(value_type = String, example = "10:45:00")]
    pub hora_fin: NaiveTime,
}

impl RecreoInfo {
    pub fn desde(r: &Recreo) -> Self {
        Self {
            id: r.id,
            nombre: r.nombre.clone(),
            turno: Turno::desde_texto(&r.turno).unwrap_or_default(),
            modalidad: ModalidadRecreo::desde_texto(&r.modalidad).unwrap_or_default(),
            hora_inicio: r.hora_inicio,
            hora_fin: r.hora_fin,
        }
    }
}

/// ¿Hay un recreo en curso? ¿Cuál es el próximo? Todo según la hora local de la escuela.
/// Los campos que no corresponden van como `null` (no se omiten).
#[derive(Debug, Clone, PartialEq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EstadoRecreo {
    pub activo: bool,
    pub recreo_actual: Option<RecreoInfo>,
    pub proximo: Option<RecreoInfo>,
    pub minutos_para_proximo: Option<i32>,
    pub minutos_restantes: Option<i32>,
    pub recreos_hoy: i32,
    pub recreos_transcurridos_hoy: i32,
    /// Hora local de la escuela, sin zona (como la escribe .NET: `2026-12-18T11:46:42.62`).
    #[serde(serialize_with = "fecha::serializar_local")]
    #[schema(value_type = String, example = "2026-12-18T11:46:42.62")]
    pub hora_servidor: NaiveDateTime,
}
