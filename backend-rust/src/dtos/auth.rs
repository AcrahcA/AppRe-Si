//! Cuerpos de pedido y respuesta de `/api/auth`. Los nombres y los mensajes de validación son los de
//! la API de C# (DTOs `LoginRequest`, `RegisterRequest`, `AuthResponse` y `EstudianteDto`).

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use validator::{Validate, ValidationErrors};

use crate::models::{Estudiante, Turno};
use crate::services::racha;
use crate::utils::json::texto_o_vacio;
use crate::utils::validacion::{agregar, largo, requerido};

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudLogin {
    #[serde(default, deserialize_with = "texto_o_vacio")]
    pub username: String,
    #[serde(default, deserialize_with = "texto_o_vacio")]
    pub password: String,
}

/// `[Required] Username`, `[Required] Password`.
impl Validate for SolicitudLogin {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        requerido(&mut errores, "username", &self.username);
        requerido(&mut errores, "password", &self.password);
        if errores.is_empty() {
            Ok(())
        } else {
            Err(errores)
        }
    }
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudRegistro {
    #[serde(default, deserialize_with = "texto_o_vacio")]
    pub nombre_completo: String,
    #[serde(default, deserialize_with = "texto_o_vacio")]
    pub username: String,
    #[serde(default, deserialize_with = "texto_o_vacio")]
    pub password: String,
    #[serde(default)]
    pub escuela_id: i32,
    #[serde(default)]
    pub curso_id: i32,
    #[serde(default)]
    pub turno: Turno,
    #[serde(default)]
    pub avatar_id: i32,
}

/// Mismas reglas que `RegisterRequest` en C#: obligatorio + largo, y el usuario sólo con
/// `^[a-zA-Z0-9_.]+$`.
impl Validate for SolicitudRegistro {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        if requerido(&mut errores, "nombre_completo", &self.nombre_completo) {
            largo(
                &mut errores,
                "nombre_completo",
                &self.nombre_completo,
                3,
                120,
            );
        }
        if requerido(&mut errores, "username", &self.username) {
            largo(&mut errores, "username", &self.username, 3, 40);
            let valido = self
                .username
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.');
            if !valido {
                agregar(
                    &mut errores,
                    "username",
                    "El usuario sólo puede tener letras, números, punto y guion bajo",
                );
            }
        }
        if requerido(&mut errores, "password", &self.password) {
            largo(&mut errores, "password", &self.password, 6, 100);
        }
        if errores.is_empty() {
            Ok(())
        } else {
            Err(errores)
        }
    }
}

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

/// Datos del administrador que ve el panel.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AdministradorDto {
    pub id: i32,
    pub username: String,
    pub nombre: String,
}

/// Respuesta de registro y login. `usuario` es un `EstudianteDto` o un `AdministradorDto` según el rol.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct RespuestaAuth {
    /// Token JWT (vacío para el administrador: su token va sólo en la cookie HttpOnly).
    pub token: String,
    pub rol: &'static str,
    #[schema(value_type = Object)]
    pub usuario: serde_json::Value,
}
