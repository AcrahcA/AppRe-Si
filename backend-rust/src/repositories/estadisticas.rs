//! Consultas de las estadísticas del panel. Copian la forma de las de EF en C# (sin `ORDER BY` en las
//! agrupaciones, igual que allá): así PostgreSQL devuelve las filas en el mismo orden.

use sqlx::PgPool;

use crate::models::panel::{CantidadPorEstado, CantidadPorMaterial, EscuelaEnRanking};

/// Totales de escuelas, alumnos, tachos y grupos.
pub struct Totales {
    pub escuelas: i32,
    pub estudiantes: i32,
    pub tachos: i32,
    pub grupos: i32,
}

pub async fn entregas_por_estado(pool: &PgPool) -> Result<Vec<CantidadPorEstado>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT e."Estado", count(*)::int AS "Cantidad"
           FROM "Entregas" AS e
           GROUP BY e."Estado""#,
    )
    .fetch_all(pool)
    .await
}

/// Reciclajes canjeados por material (las entregas sin material no cuentan).
pub async fn reciclajes_por_material(
    pool: &PgPool,
) -> Result<Vec<CantidadPorMaterial>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT e."MaterialDetectado" AS "Material", count(*)::int AS "Cantidad"
           FROM "Entregas" AS e
           WHERE e."Estado" = 'Canjeado' AND e."MaterialDetectado" IS NOT NULL
           GROUP BY e."MaterialDetectado""#,
    )
    .fetch_all(pool)
    .await
}

/// Escuelas ordenadas por reciclajes canjeados (de más a menos), con su cantidad de alumnos.
pub async fn ranking_de_escuelas(pool: &PgPool) -> Result<Vec<EscuelaEnRanking>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT e."Id", e."Nombre", (
               SELECT count(*)::int
               FROM "Estudiantes" AS e0
               WHERE e0."EscuelaId" = e."Id") AS "Estudiantes", (
               SELECT count(*)::int
               FROM "Entregas" AS e1
               WHERE e1."EscuelaId" = e."Id" AND e1."Estado" = 'Canjeado') AS "Reciclajes"
           FROM "Escuelas" AS e
           ORDER BY (
               SELECT count(*)::int
               FROM "Entregas" AS e1
               WHERE e1."EscuelaId" = e."Id" AND e1."Estado" = 'Canjeado') DESC"#,
    )
    .fetch_all(pool)
    .await
}

pub async fn totales(pool: &PgPool) -> Result<Totales, sqlx::Error> {
    let (escuelas, estudiantes, tachos, grupos) = sqlx::query_as(
        r#"SELECT (SELECT count(*)::int FROM "Escuelas"),
                  (SELECT count(*)::int FROM "Estudiantes"),
                  (SELECT count(*)::int FROM "Tachos"),
                  (SELECT count(*)::int FROM "Grupos")"#,
    )
    .fetch_one(pool)
    .await?;
    Ok(Totales {
        escuelas,
        estudiantes,
        tachos,
        grupos,
    })
}
