//! Cuerpos de pedido y respuesta de `/api/auth`. Los nombres y los mensajes de validación son los de
//! la API de C# (DTOs `LoginRequest`, `RegisterRequest` y `AuthResponse`).

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use validator::{Validate, ValidationErrors};

use crate::models::Turno;
use crate::utils::json::texto_o_vacio;
use crate::utils::validacion::{agregar, requerido, requerido_con_largo};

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
    /// `None` si vino `null` o no vino (`[StringLength]` no revisa null, pero sí el texto vacío).
    #[serde(default)]
    pub nombre_completo: Option<String>,
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default)]
    pub password: Option<String>,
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
/// `^[a-zA-Z0-9_.]+$` (como `[RegularExpression]`, no se revisa si falta o está vacío, pero sí si tiene
/// espacios).
impl Validate for SolicitudRegistro {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        let nombre = self.nombre_completo.as_deref();
        requerido_con_largo(&mut errores, "nombre_completo", nombre, 3, 120);
        let username = self.username.as_deref();
        requerido_con_largo(&mut errores, "username", username, 3, 40);
        let username = username.unwrap_or_default();
        let valido = username
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.');
        if !username.is_empty() && !valido {
            agregar(
                &mut errores,
                "username",
                "El usuario sólo puede tener letras, números, punto y guion bajo",
            );
        }
        let password = self.password.as_deref();
        requerido_con_largo(&mut errores, "password", password, 6, 100);
        if errores.is_empty() {
            Ok(())
        } else {
            Err(errores)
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
