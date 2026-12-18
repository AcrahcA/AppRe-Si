//! Consultas SQL de entregas.

use chrono::{DateTime, Utc};
use sqlx::PgPool;

use crate::models::EstadoEntrega;

/// Fechas (UTC) de los canjes de un alumno desde `desde` inclusive.
pub async fn fechas_de_canje_desde(
    pool: &PgPool,
    estudiante_id: i32,
    desde: DateTime<Utc>,
) -> Result<Vec<DateTime<Utc>>, sqlx::Error> {
    sqlx::query_scalar(
        r#"SELECT "FechaCanje"
           FROM "Entregas"
           WHERE "EstudianteId" = $1 AND "Estado" = $2 AND "FechaCanje" >= $3"#,
    )
    .bind(estudiante_id)
    .bind(EstadoEntrega::Canjeado.como_texto())
    .bind(desde)
    .fetch_all(pool)
    .await
}

/// Entregas de un alumno pendientes de canje que todavía no vencieron a la hora `ahora`.
pub async fn pendientes_vigentes(
    pool: &PgPool,
    estudiante_id: i32,
    ahora: DateTime<Utc>,
) -> Result<i64, sqlx::Error> {
    sqlx::query_scalar(
        r#"SELECT COUNT(*)
           FROM "Entregas"
           WHERE "EstudianteId" = $1 AND "Estado" = $2 AND "ExpiraEn" > $3"#,
    )
    .bind(estudiante_id)
    .bind(EstadoEntrega::Pendiente.como_texto())
    .bind(ahora)
    .fetch_one(pool)
    .await
}
