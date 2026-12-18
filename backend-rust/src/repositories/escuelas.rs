//! Consultas SQL de escuelas y cursos.

use sqlx::PgPool;

use crate::models::{Curso, Escuela};

/// Escuelas activas, por nombre (las que se pueden elegir al registrarse).
pub async fn activas(pool: &PgPool) -> Result<Vec<Escuela>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT "Id", "Nombre", "Direccion", "Activa"
           FROM "Escuelas"
           WHERE "Activa"
           ORDER BY "Nombre", "Id""#,
    )
    .fetch_all(pool)
    .await
}

/// Cursos de las escuelas indicadas, por nombre.
pub async fn cursos_de(pool: &PgPool, escuelas: &[i32]) -> Result<Vec<Curso>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT "Id", "EscuelaId", "Nombre"
           FROM "Cursos"
           WHERE "EscuelaId" = ANY($1)
           ORDER BY "Nombre", "Id""#,
    )
    .bind(escuelas)
    .fetch_all(pool)
    .await
}
