//! Entidades de avatares: las filas de `Avatares` y `EstudianteAvatares` (la colección de cada alumno).

use serde::Serialize;
use sqlx::FromRow;
use utoipa::ToSchema;

/// Mascota ecológica evolutiva del catálogo (Tomate, Hornero, Mariposa…). El panel la recibe entera, con
/// los campos en este orden (el de la entidad `Avatar` de C#).
#[derive(Debug, Clone, FromRow, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "PascalCase")]
pub struct Avatar {
    pub id: i32,
    pub nombre: String,
    /// Clase visible en la tarjeta: Verdura, Insecto, Animal…
    pub clase: String,
    pub descripcion: String,
    /// Clave que usa la app para elegir las imágenes (tomate, hornero, mariposa).
    pub clave: String,
    /// Nombre de cada una de las 4 etapas (ej: Semilla, Hoja, Flor, Fruto). Alguno puede ser `null`: el
    /// panel de C# lo acepta y lo guarda así.
    pub nombres_etapas: Vec<Option<String>>,
    /// XP necesaria para desbloquearlo después del registro.
    pub costo_desbloqueo: i32,
    pub activo: bool,
}

/// Un avatar de la colección de un alumno, con los datos del avatar ya unidos en la consulta.
/// En la consulta, el id de la fila de la colección se llama `ColeccionId` (el `Id` es el del avatar).
#[derive(Debug, Clone, FromRow)]
#[sqlx(rename_all = "PascalCase")]
pub struct EstudianteAvatar {
    #[sqlx(rename = "ColeccionId")]
    pub id: i32,
    pub estudiante_id: i32,
    pub avatar_id: i32,
    pub nivel: i32,
    pub xp_en_nivel: i32,
    pub xp_total_invertida: i32,
    #[sqlx(flatten)]
    pub avatar: Avatar,
}
