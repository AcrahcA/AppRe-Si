//! Formatos JSON de avatares (DTOs `AvatarDto` y `AvatarColeccionDto` de la API de C#).

use serde::Serialize;
use utoipa::ToSchema;

use crate::models::{Avatar, Estudiante, EstudianteAvatar};
use crate::services::progresion;

/// Un avatar del catálogo.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AvatarDto {
    pub id: i32,
    pub nombre: String,
    pub clase: String,
    pub clave: String,
    pub descripcion: String,
    pub nombres_etapas: Vec<String>,
    pub costo_desbloqueo: i32,
}

impl AvatarDto {
    pub fn desde(a: &Avatar) -> Self {
        Self {
            id: a.id,
            nombre: a.nombre.clone(),
            clase: a.clase.clone(),
            clave: a.clave.clone(),
            descripcion: a.descripcion.clone(),
            nombres_etapas: a.nombres_etapas.clone(),
            costo_desbloqueo: a.costo_desbloqueo,
        }
    }
}

/// Un avatar de la colección de un alumno, con su progreso.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AvatarColeccionDto {
    /// Id de la fila de la colección (no el del avatar).
    pub id: i32,
    pub avatar: AvatarDto,
    pub nivel: i32,
    pub etapa: i32,
    pub nombre_etapa: String,
    /// `null` en la última etapa.
    pub proxima_etapa: Option<String>,
    pub xp_en_nivel: i32,
    pub xp_para_siguiente: i32,
    pub xp_total_invertida: i32,
    pub completo: bool,
    pub es_base: bool,
    pub es_activo: bool,
}

impl AvatarColeccionDto {
    /// Igual que `Mapper.ToDto(EstudianteAvatar, Estudiante)` en C#: si al avatar le falta el nombre
    /// de una etapa, se usa "Etapa N".
    pub fn desde(ea: &EstudianteAvatar, e: &Estudiante) -> Self {
        let etapa = progresion::etapa_de(ea.nivel);
        let nombres = &ea.avatar.nombres_etapas;
        let nombre = |i: i32| {
            usize::try_from(i - 1)
                .ok()
                .and_then(|indice| nombres.get(indice))
                .cloned()
                .unwrap_or_else(|| format!("Etapa {i}"))
        };
        Self {
            id: ea.id,
            avatar: AvatarDto::desde(&ea.avatar),
            nivel: ea.nivel,
            etapa,
            nombre_etapa: nombre(etapa),
            proxima_etapa: (etapa < progresion::ETAPAS).then(|| nombre(etapa + 1)),
            xp_en_nivel: ea.xp_en_nivel,
            xp_para_siguiente: progresion::xp_para_siguiente(ea.nivel),
            xp_total_invertida: ea.xp_total_invertida,
            completo: ea.nivel >= progresion::NIVEL_MAXIMO,
            es_base: ea.avatar_id == e.avatar_base_id,
            es_activo: Some(ea.id) == e.avatar_activo_id,
        }
    }
}
