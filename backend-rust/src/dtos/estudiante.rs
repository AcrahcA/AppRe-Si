//! Cuerpos de pedido y respuesta de `/api/me` (DTOs `EstudianteDto`, `ProgresoHoyDto`, `DashboardDto`,
//! `PushTokenRequest` y `TemaRequest` de la API de C#).

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use validator::{Validate, ValidationErrors};

use crate::dtos::avatares::AvatarColeccionDto;
use crate::dtos::recreos::EstadoRecreo;
use crate::models::{Estudiante, Turno};
use crate::services::racha;
use crate::utils::json::texto_o_vacio;
use crate::utils::validacion::{expresion_regular, requerido};

/// Datos del alumno que ven la app y el panel.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EstudianteDto {
    pub id: i32,
    pub nombre_completo: String,
    pub username: String,
    pub escuela_id: i32,
    pub escuela: String,
    pub curso_id: i32,
    pub curso: String,
    pub turno: Turno,
    pub xp_banco: i32,
    pub total_reciclajes: i32,
    pub racha_actual: i32,
    pub racha_maxima: i32,
    pub vidas_racha: i32,
    pub avatar_base_id: i32,
    pub avatar_activo_id: Option<i32>,
    pub tema_preferido: Option<String>,
}

impl EstudianteDto {
    pub fn desde(e: &Estudiante, hoy: chrono::NaiveDate) -> Self {
        Self {
            id: e.id,
            nombre_completo: e.nombre_completo.clone(),
            username: e.username.clone(),
            escuela_id: e.escuela_id,
            escuela: e.escuela_nombre.clone(),
            curso_id: e.curso_id,
            curso: e.curso_nombre.clone(),
            turno: Turno::desde_texto(&e.turno).unwrap_or_default(),
            xp_banco: e.xp_banco,
            total_reciclajes: e.total_reciclajes,
            racha_actual: racha::racha_vigente(
                e.ultimo_dia_racha,
                e.racha_actual,
                e.vidas_racha,
                hoy,
            ),
            racha_maxima: e.racha_maxima,
            vidas_racha: e.vidas_racha,
            avatar_base_id: e.avatar_base_id,
            avatar_activo_id: e.avatar_activo_id,
            tema_preferido: e.tema_preferido.clone(),
        }
    }
}

/// Progreso del día en la pantalla de inicio.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ProgresoHoyDto {
    pub recreos_transcurridos: i32,
    pub recreos_hoy: i32,
    pub residuos_hoy: i32,
    pub meta_diaria: i32,
}

/// Datos de la pantalla de inicio de la app.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DashboardDto {
    pub estudiante: EstudianteDto,
    pub avatar_activo: Option<AvatarColeccionDto>,
    pub hoy: ProgresoHoyDto,
    /// Lunes a viernes de la semana actual: `true` si ese día hubo al menos un canje.
    #[schema(value_type = Vec<bool>)]
    pub semana_actual: [bool; 5],
    pub pendientes_de_canje: i32,
    pub recreo: EstadoRecreo,
}

/// `PUT /api/me/push-token`.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudPushToken {
    #[serde(default, deserialize_with = "texto_o_vacio")]
    pub token: String,
}

/// `[Required] Token`.
impl Validate for SolicitudPushToken {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        requerido(&mut errores, "token", &self.token);
        if errores.is_empty() {
            Ok(())
        } else {
            Err(errores)
        }
    }
}

/// Temas que acepta `PUT /api/me/tema`.
pub const TEMAS: [&str; 3] = ["claro", "oscuro", "sistema"];
const PATRON_TEMA: &str = "^(claro|oscuro|sistema)$";

/// `PUT /api/me/tema`.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudTema {
    /// claro, oscuro o sistema.
    #[serde(default, deserialize_with = "texto_o_vacio")]
    pub tema: String,
}

/// `[Required, RegularExpression("^(claro|oscuro|sistema)$")] Tema`.
impl Validate for SolicitudTema {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        requerido(&mut errores, "tema", &self.tema);
        let cumple = TEMAS.contains(&self.tema.as_str());
        expresion_regular(&mut errores, "tema", &self.tema, PATRON_TEMA, cumple);
        if errores.is_empty() {
            Ok(())
        } else {
            Err(errores)
        }
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn errores<T: Validate>(v: &T) -> serde_json::Value {
        match v.validate() {
            Ok(()) => serde_json::Value::Null,
            Err(e) => match crate::errors::ErrorApi::from(e) {
                crate::errors::ErrorApi::Validacion(campos) => serde_json::json!(campos),
                otro => panic!("no es de validación: {otro:?}"),
            },
        }
    }

    #[test]
    fn tema_acepta_solo_los_tres_valores() {
        for tema in TEMAS {
            let s = SolicitudTema { tema: tema.into() };
            assert!(s.validate().is_ok(), "{tema}");
        }
        let regex = "The field Tema must match the regular expression '^(claro|oscuro|sistema)$'.";
        let requerido = "The Tema field is required.";
        for (tema, esperado) in [
            ("", vec![requerido]),
            ("azul", vec![regex]),
            ("Claro", vec![regex]),
            ("claro\n", vec![regex]),
            ("  ", vec![requerido, regex]),
        ] {
            let s = SolicitudTema { tema: tema.into() };
            assert_eq!(
                errores(&s),
                serde_json::json!({ "Tema": esperado }),
                "{tema:?}"
            );
        }
    }

    #[test]
    fn push_token_obligatorio() {
        let s = SolicitudPushToken { token: " ".into() };
        assert_eq!(
            errores(&s),
            serde_json::json!({ "Token": ["The Token field is required."] })
        );
        let s = SolicitudPushToken {
            token: "ExponentPushToken[abc]".into(),
        };
        assert!(s.validate().is_ok());
    }
}
