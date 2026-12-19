//! Consultas SQL de tachos.

use sqlx::{PgConnection, PgExecutor, PgPool};

use crate::models::Tacho;
use crate::models::panel::{TachoDeEscuela, TachoDelPanel};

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

// ---------- panel de administración ----------

/// Los datos de un tacho que carga el panel.
pub struct DatosTacho<'a> {
    pub escuela_id: i32,
    pub ubicacion: &'a str,
    pub nfc_token: &'a str,
    pub qr_codigo: &'a str,
    pub activo: bool,
}

/// Columnas de la lista del panel: el tacho, el nombre de su escuela y cuántas entregas se canjearon en él.
macro_rules! lista_de_tachos {
    ($filtro:literal) => {
        concat!(
            r#"SELECT t."Id", t."EscuelaId", e."Nombre" AS "Escuela", t."Ubicacion", t."NfcToken",
                      t."QrCodigo", t."Activo", (
                   SELECT count(*)::int
                   FROM "Entregas" AS e0
                   WHERE e0."TachoId" = t."Id") AS "Canjes"
               FROM "Tachos" AS t
               INNER JOIN "Escuelas" AS e ON t."EscuelaId" = e."Id""#,
            $filtro,
            r#"
               ORDER BY t."EscuelaId", t."Ubicacion""#
        )
    };
}

/// Tachos de todas las escuelas, o de una, por escuela y ubicación.
pub async fn del_panel(
    pool: &PgPool,
    escuela_id: Option<i32>,
) -> Result<Vec<TachoDelPanel>, sqlx::Error> {
    match escuela_id {
        None => sqlx::query_as(lista_de_tachos!("")).fetch_all(pool).await,
        Some(id) => {
            sqlx::query_as(lista_de_tachos!(
                r#"
               WHERE t."EscuelaId" = $1"#
            ))
            .bind(id)
            .fetch_all(pool)
            .await
        }
    }
}

/// Tachos de una escuela, en el orden en que los trae la base (después se ordenan como en C#).
pub async fn de_escuela(
    pool: &PgPool,
    escuela_id: i32,
) -> Result<Vec<TachoDeEscuela>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT t."Id", t."Ubicacion", t."NfcToken", t."QrCodigo", t."Activo"
           FROM (
               SELECT e."Id"
               FROM "Escuelas" AS e
               WHERE e."Id" = $1
               LIMIT 1
           ) AS e0
           INNER JOIN "Tachos" AS t ON e0."Id" = t."EscuelaId"
           ORDER BY e0."Id""#,
    )
    .bind(escuela_id)
    .fetch_all(pool)
    .await
}

pub async fn existe(pool: &PgPool, id: i32) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Tachos" AS t WHERE t."Id" = $1)"#)
        .bind(id)
        .fetch_one(pool)
        .await
}

/// Crea un tacho y devuelve su id. Falla si el token NFC o el código QR ya existen (índices únicos).
pub async fn crear<'e>(
    ejecutor: impl PgExecutor<'e>,
    t: &DatosTacho<'_>,
) -> Result<i32, sqlx::Error> {
    sqlx::query_scalar(
        r#"INSERT INTO "Tachos" ("Activo", "EscuelaId", "NfcToken", "QrCodigo", "Ubicacion")
           VALUES ($1, $2, $3, $4, $5)
           RETURNING "Id""#,
    )
    .bind(t.activo)
    .bind(t.escuela_id)
    .bind(t.nfc_token)
    .bind(t.qr_codigo)
    .bind(t.ubicacion)
    .fetch_one(ejecutor)
    .await
}

/// Cambia los datos de un tacho. Un token NFC o código QR `None` queda como estaba.
pub async fn editar(
    pool: &PgPool,
    id: i32,
    escuela_id: i32,
    ubicacion: &str,
    activo: bool,
    nfc_token: Option<&str>,
    qr_codigo: Option<&str>,
) -> Result<u64, sqlx::Error> {
    sqlx::query(
        r#"UPDATE "Tachos" SET "Activo" = $2, "EscuelaId" = $3, "Ubicacion" = $4,
                  "NfcToken" = COALESCE($5, "NfcToken"), "QrCodigo" = COALESCE($6, "QrCodigo")
           WHERE "Id" = $1"#,
    )
    .bind(id)
    .bind(activo)
    .bind(escuela_id)
    .bind(ubicacion)
    .bind(nfc_token)
    .bind(qr_codigo)
    .execute(pool)
    .await
    .map(|r| r.rows_affected())
}

/// Cambia los dos códigos de un tacho; devuelve cuántas filas cambió (0 si no existe).
pub async fn cambiar_codigos(
    pool: &PgPool,
    id: i32,
    nfc_token: &str,
    qr_codigo: &str,
) -> Result<u64, sqlx::Error> {
    sqlx::query(r#"UPDATE "Tachos" SET "NfcToken" = $2, "QrCodigo" = $3 WHERE "Id" = $1"#)
        .bind(id)
        .bind(nfc_token)
        .bind(qr_codigo)
        .execute(pool)
        .await
        .map(|r| r.rows_affected())
}

/// ¿Se canjeó alguna entrega en el tacho? (entonces no se borra: se da de baja).
pub async fn tiene_entregas(pool: &PgPool, id: i32) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Entregas" AS e WHERE e."TachoId" = $1)"#)
        .bind(id)
        .fetch_one(pool)
        .await
}

pub async fn dar_de_baja(pool: &PgPool, id: i32) -> Result<u64, sqlx::Error> {
    sqlx::query(r#"UPDATE "Tachos" SET "Activo" = FALSE WHERE "Id" = $1"#)
        .bind(id)
        .execute(pool)
        .await
        .map(|r| r.rows_affected())
}

pub async fn borrar(pool: &PgPool, id: i32) -> Result<u64, sqlx::Error> {
    sqlx::query(r#"DELETE FROM "Tachos" WHERE "Id" = $1"#)
        .bind(id)
        .execute(pool)
        .await
        .map(|r| r.rows_affected())
}
