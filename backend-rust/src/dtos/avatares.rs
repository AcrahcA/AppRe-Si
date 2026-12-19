//! Formatos JSON de avatares (DTOs `AvatarDto` y `AvatarColeccionDto` de la API de C#).

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use validator::{Validate, ValidationErrors};

use crate::models::{Avatar, Estudiante, EstudianteAvatar};
use crate::services::progresion::{self, ResultadoInversion};
use crate::utils::validacion::rango;

/// Un avatar del catálogo.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AvatarDto {
    pub id: i32,
    pub nombre: String,
    pub clase: String,
    pub clave: String,
    pub descripcion: String,
    pub nombres_etapas: Vec<Option<String>>,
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
    /// `null` si el avatar tiene esa etapa sin nombre.
    pub nombre_etapa: Option<String>,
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
    /// de una etapa (la lista es más corta), se usa "Etapa N"; si está pero es `null`, queda `null`.
    pub fn desde(ea: &EstudianteAvatar, e: &Estudiante) -> Self {
        let etapa = progresion::etapa_de(ea.nivel);
        let nombres = &ea.avatar.nombres_etapas;
        let nombre = |i: i32| match usize::try_from(i - 1).ok().and_then(|j| nombres.get(j)) {
            Some(nombre) => nombre.clone(),
            None => Some(format!("Etapa {i}")),
        };
        Self {
            id: ea.id,
            avatar: AvatarDto::desde(&ea.avatar),
            nivel: ea.nivel,
            etapa,
            nombre_etapa: nombre(etapa),
            proxima_etapa: (etapa < progresion::ETAPAS)
                .then(|| nombre(etapa + 1))
                .flatten(),
            xp_en_nivel: ea.xp_en_nivel,
            xp_para_siguiente: progresion::xp_para_siguiente(ea.nivel),
            xp_total_invertida: ea.xp_total_invertida,
            completo: ea.nivel >= progresion::NIVEL_MAXIMO,
            es_base: ea.avatar_id == e.avatar_base_id,
            es_activo: Some(ea.id) == e.avatar_activo_id,
        }
    }
}

/// `GET /api/avatares`: la colección del alumno y los avatares que todavía puede desbloquear.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ColeccionDto {
    pub xp_banco: i32,
    pub coleccion: Vec<AvatarColeccionDto>,
    pub bloqueados: Vec<AvatarDto>,
}

/// `POST /api/avatares/{id}/invertir`: XP del banco a invertir en el avatar.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudInversion {
    /// De 1 a 1.000.000. Si falta, 0 (y no pasa la validación).
    #[serde(default)]
    pub xp: i32,
}

/// `[Range(1, 1_000_000)] Xp`.
impl Validate for SolicitudInversion {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        rango(&mut errores, "xp", self.xp.into(), 1, 1_000_000);
        if errores.is_empty() {
            Ok(())
        } else {
            Err(errores)
        }
    }
}

/// Qué pasó al invertir (`Progresion.ResultadoInversion` en C#).
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ResultadoInversionDto {
    pub xp_usada: i32,
    pub nivel_anterior: i32,
    pub nivel_nuevo: i32,
    pub subio_nivel: bool,
    pub cambio_etapa: bool,
}

impl From<ResultadoInversion> for ResultadoInversionDto {
    fn from(r: ResultadoInversion) -> Self {
        Self {
            xp_usada: r.xp_usada,
            nivel_anterior: r.nivel_anterior,
            nivel_nuevo: r.nivel_nuevo,
            subio_nivel: r.subio_nivel,
            cambio_etapa: r.cambio_etapa,
        }
    }
}

/// Respuesta de la inversión: el resultado, el avatar como quedó y el banco de XP.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct InversionDto {
    pub resultado: ResultadoInversionDto,
    pub avatar: AvatarColeccionDto,
    pub xp_banco: i32,
}

/// Respuesta del desbloqueo: el banco de XP que queda.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DesbloqueoDto {
    pub xp_banco: i32,
}
