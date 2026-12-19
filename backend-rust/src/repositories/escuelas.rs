//! Consultas SQL de escuelas y cursos.

use chrono::{DateTime, Utc};
use sqlx::{PgExecutor, PgPool};

use crate::models::panel::{CursoDeEscuela, EscuelaResumen};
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

// ---------- panel de administración ----------
// Las consultas copian la forma de las que arma EF Core en la API de C#: así PostgreSQL devuelve las
// filas empatadas en el mismo orden.

/// Todas las escuelas por nombre, con cuántos cursos, recreos y tachos tiene cada una.
pub async fn resumen(pool: &PgPool) -> Result<Vec<EscuelaResumen>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT e."Id", e."Nombre", e."Direccion", e."Activa", (
               SELECT count(*)::int
               FROM "Cursos" AS c
               WHERE e."Id" = c."EscuelaId") AS "Cursos", (
               SELECT count(*)::int
               FROM "Recreos" AS r
               WHERE e."Id" = r."EscuelaId") AS "Recreos", (
               SELECT count(*)::int
               FROM "Tachos" AS t
               WHERE e."Id" = t."EscuelaId") AS "Tachos"
           FROM "Escuelas" AS e
           ORDER BY e."Nombre""#,
    )
    .fetch_all(pool)
    .await
}

pub async fn por_id(pool: &PgPool, id: i32) -> Result<Option<Escuela>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT e."Id", e."Nombre", e."Direccion", e."Activa"
           FROM "Escuelas" AS e
           WHERE e."Id" = $1
           ORDER BY e."Id"
           LIMIT 1"#,
    )
    .bind(id)
    .fetch_optional(pool)
    .await
}

/// Cursos de una escuela, en el orden en que los trae la base (después se ordenan como en C#).
pub async fn cursos_de_escuela(
    pool: &PgPool,
    escuela_id: i32,
) -> Result<Vec<CursoDeEscuela>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT c."Id", c."Nombre"
           FROM (
               SELECT e."Id"
               FROM "Escuelas" AS e
               WHERE e."Id" = $1
               LIMIT 1
           ) AS e0
           INNER JOIN "Cursos" AS c ON e0."Id" = c."EscuelaId"
           ORDER BY e0."Id""#,
    )
    .bind(escuela_id)
    .fetch_all(pool)
    .await
}

pub async fn existe(pool: &PgPool, id: i32) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Escuelas" AS e WHERE e."Id" = $1)"#)
        .bind(id)
        .fetch_one(pool)
        .await
}

/// Crea una escuela y devuelve su id.
pub async fn crear<'e>(
    ejecutor: impl PgExecutor<'e>,
    nombre: &str,
    direccion: &str,
    activa: bool,
    creada_en: DateTime<Utc>,
) -> Result<i32, sqlx::Error> {
    sqlx::query_scalar(
        r#"INSERT INTO "Escuelas" ("Activa", "CreadaEn", "Direccion", "Nombre")
           VALUES ($1, $2, $3, $4)
           RETURNING "Id""#,
    )
    .bind(activa)
    .bind(creada_en)
    .bind(direccion)
    .bind(nombre)
    .fetch_one(ejecutor)
    .await
}

/// ¿Hay alguna escuela? (la escuela demo sólo se crea en una base sin escuelas).
pub async fn hay_alguna<'e>(ejecutor: impl PgExecutor<'e>) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Escuelas" AS e)"#)
        .fetch_one(ejecutor)
        .await
}

/// Cambia los datos de una escuela; devuelve cuántas filas cambió (0 si no existe).
pub async fn editar(
    pool: &PgPool,
    id: i32,
    nombre: &str,
    direccion: &str,
    activa: bool,
) -> Result<u64, sqlx::Error> {
    sqlx::query(
        r#"UPDATE "Escuelas" SET "Activa" = $2, "Direccion" = $3, "Nombre" = $4
           WHERE "Id" = $1"#,
    )
    .bind(id)
    .bind(activa)
    .bind(direccion)
    .bind(nombre)
    .execute(pool)
    .await
    .map(|r| r.rows_affected())
}

/// ¿Hay alumnos de la escuela? (una escuela con alumnos no se borra).
pub async fn tiene_estudiantes(pool: &PgPool, escuela_id: i32) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(
        r#"SELECT EXISTS (SELECT 1 FROM "Estudiantes" AS e WHERE e."EscuelaId" = $1)"#,
    )
    .bind(escuela_id)
    .fetch_one(pool)
    .await
}

/// Borra una escuela (sus cursos, recreos y tachos se borran en cascada); devuelve cuántas filas borró.
pub async fn borrar(pool: &PgPool, id: i32) -> Result<u64, sqlx::Error> {
    sqlx::query(r#"DELETE FROM "Escuelas" WHERE "Id" = $1"#)
        .bind(id)
        .execute(pool)
        .await
        .map(|r| r.rows_affected())
}

/// ¿La escuela ya tiene un curso con ese nombre (exacto)?
pub async fn curso_existe(
    pool: &PgPool,
    escuela_id: i32,
    nombre: &str,
) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(
        r#"SELECT EXISTS (
               SELECT 1 FROM "Cursos" AS c WHERE c."EscuelaId" = $1 AND c."Nombre" = $2)"#,
    )
    .bind(escuela_id)
    .bind(nombre)
    .fetch_one(pool)
    .await
}

/// Crea un curso y devuelve su id.
pub async fn crear_curso<'e>(
    ejecutor: impl PgExecutor<'e>,
    escuela_id: i32,
    nombre: &str,
) -> Result<i32, sqlx::Error> {
    sqlx::query_scalar(
        r#"INSERT INTO "Cursos" ("EscuelaId", "Nombre")
           VALUES ($1, $2)
           RETURNING "Id""#,
    )
    .bind(escuela_id)
    .bind(nombre)
    .fetch_one(ejecutor)
    .await
}

/// ¿Hay alumnos en el curso? (un curso con alumnos no se borra).
pub async fn curso_tiene_estudiantes(pool: &PgPool, curso_id: i32) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Estudiantes" AS e WHERE e."CursoId" = $1)"#)
        .bind(curso_id)
        .fetch_one(pool)
        .await
}

/// Borra un curso; devuelve cuántas filas borró (0 si no existe).
pub async fn borrar_curso(pool: &PgPool, id: i32) -> Result<u64, sqlx::Error> {
    sqlx::query(r#"DELETE FROM "Cursos" WHERE "Id" = $1"#)
        .bind(id)
        .execute(pool)
        .await
        .map(|r| r.rows_affected())
}
