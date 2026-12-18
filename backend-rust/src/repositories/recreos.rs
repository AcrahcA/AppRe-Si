//! Consultas SQL de recreos.

use sqlx::PgPool;

use crate::models::Recreo;

/// Recreos activos de una escuela y un turno, por hora de inicio.
pub async fn activos_de(
    pool: &PgPool,
    escuela_id: i32,
    turno: &str,
) -> Result<Vec<Recreo>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT "Id", "EscuelaId", "Nombre", "Turno", "Modalidad", "HoraInicio", "HoraFin",
                  "DiasSemana", "Activo"
           FROM "Recreos"
           WHERE "EscuelaId" = $1 AND "Turno" = $2 AND "Activo"
           ORDER BY "HoraInicio""#,
    )
    .bind(escuela_id)
    .bind(turno)
    .fetch_all(pool)
    .await
}
