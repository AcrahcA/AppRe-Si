//! Consultas SQL de recreos.

use chrono::NaiveTime;
use sqlx::{PgExecutor, PgPool};

use crate::models::Recreo;
use crate::models::panel::RecreoDeEscuela;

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

// ---------- panel de administración ----------

/// Los datos de un recreo que carga el panel.
pub struct DatosRecreo<'a> {
    pub nombre: &'a str,
    pub turno: &'a str,
    pub modalidad: &'a str,
    pub hora_inicio: NaiveTime,
    pub hora_fin: NaiveTime,
    pub dias_semana: &'a [i32],
    pub activo: bool,
}

/// Recreos de una escuela, en el orden en que los trae la base (después se ordenan como en C#).
pub async fn de_escuela(
    pool: &PgPool,
    escuela_id: i32,
) -> Result<Vec<RecreoDeEscuela>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT r."Id", r."Nombre", r."Turno", r."Modalidad", r."HoraInicio", r."HoraFin",
                  r."DiasSemana", r."Activo"
           FROM (
               SELECT e."Id"
               FROM "Escuelas" AS e
               WHERE e."Id" = $1
               LIMIT 1
           ) AS e0
           INNER JOIN "Recreos" AS r ON e0."Id" = r."EscuelaId"
           ORDER BY e0."Id""#,
    )
    .bind(escuela_id)
    .fetch_all(pool)
    .await
}

pub async fn existe(pool: &PgPool, id: i32) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Recreos" AS r WHERE r."Id" = $1)"#)
        .bind(id)
        .fetch_one(pool)
        .await
}

/// Crea un recreo y devuelve su id.
pub async fn crear<'e>(
    ejecutor: impl PgExecutor<'e>,
    escuela_id: i32,
    r: &DatosRecreo<'_>,
) -> Result<i32, sqlx::Error> {
    sqlx::query_scalar(
        r#"INSERT INTO "Recreos" ("Activo", "DiasSemana", "EscuelaId", "HoraFin", "HoraInicio",
                                  "Modalidad", "Nombre", "Turno")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING "Id""#,
    )
    .bind(r.activo)
    .bind(r.dias_semana)
    .bind(escuela_id)
    .bind(r.hora_fin)
    .bind(r.hora_inicio)
    .bind(r.modalidad)
    .bind(r.nombre)
    .bind(r.turno)
    .fetch_one(ejecutor)
    .await
}

/// Cambia los datos de un recreo; devuelve cuántas filas cambió (0 si no existe).
pub async fn editar(pool: &PgPool, id: i32, r: &DatosRecreo<'_>) -> Result<u64, sqlx::Error> {
    sqlx::query(
        r#"UPDATE "Recreos" SET "Activo" = $2, "DiasSemana" = $3, "HoraFin" = $4, "HoraInicio" = $5,
                  "Modalidad" = $6, "Nombre" = $7, "Turno" = $8
           WHERE "Id" = $1"#,
    )
    .bind(id)
    .bind(r.activo)
    .bind(r.dias_semana)
    .bind(r.hora_fin)
    .bind(r.hora_inicio)
    .bind(r.modalidad)
    .bind(r.nombre)
    .bind(r.turno)
    .execute(pool)
    .await
    .map(|r| r.rows_affected())
}

/// Borra un recreo; devuelve cuántas filas borró (0 si no existe).
pub async fn borrar(pool: &PgPool, id: i32) -> Result<u64, sqlx::Error> {
    sqlx::query(r#"DELETE FROM "Recreos" WHERE "Id" = $1"#)
        .bind(id)
        .execute(pool)
        .await
        .map(|r| r.rows_affected())
}
