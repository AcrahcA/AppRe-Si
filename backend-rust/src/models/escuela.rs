//! Entidades de escuelas: las filas de `Escuelas` y `Cursos`.

use sqlx::FromRow;

#[derive(Debug, Clone, FromRow)]
#[sqlx(rename_all = "PascalCase")]
pub struct Escuela {
    pub id: i32,
    pub nombre: String,
    pub direccion: String,
    pub activa: bool,
}

#[derive(Debug, Clone, FromRow)]
#[sqlx(rename_all = "PascalCase")]
pub struct Curso {
    pub id: i32,
    pub escuela_id: i32,
    /// Nombre institucional, ej: "5° 1°".
    pub nombre: String,
}
