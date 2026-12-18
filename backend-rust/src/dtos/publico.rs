//! Formatos JSON de `/api/public` (DTOs `CursoDto` y `EscuelaPublicaDto` de la API de C#).
//! Los avatares usan `dtos::avatares::AvatarDto`.

use serde::Serialize;
use utoipa::ToSchema;

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CursoDto {
    pub id: i32,
    pub nombre: String,
}

/// Escuela que se puede elegir al registrarse, con sus cursos.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EscuelaPublicaDto {
    pub id: i32,
    pub nombre: String,
    pub direccion: String,
    pub cursos: Vec<CursoDto>,
}
