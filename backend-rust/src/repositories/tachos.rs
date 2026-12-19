//! Consultas SQL de tachos.

use sqlx::PgConnection;

use crate::models::Tacho;

/// Tachos activos de una escuela.
pub async fn activos_de(
    conn: &mut PgConnection,
    escuela_id: i32,
) -> Result<Vec<Tacho>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT "Id", "Ubicacion", "NfcToken", "QrCodigo"
           FROM "Tachos"
           WHERE "EscuelaId" = $1 AND "Activo"
           ORDER BY "Id""#,
    )
    .bind(escuela_id)
    .fetch_all(conn)
    .await
}
