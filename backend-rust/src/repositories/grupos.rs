//! Consultas SQL de grupos, integrantes y mensajes. Todas parametrizadas.

use chrono::{DateTime, Utc};
use sqlx::{FromRow, PgConnection, PgPool};

use crate::models::panel::GrupoDelPanel;
use crate::models::{Grupo, GrupoResumen, Mensaje, Miembro, RolGrupo};

/// Los grupos del alumno con la cantidad de integrantes, su rol y el último mensaje. Sin `ORDER BY`,
/// igual que la consulta de EF en C# (el orden es el de las filas en la base).
pub async fn de_alumno(
    pool: &PgPool,
    estudiante_id: i32,
) -> Result<Vec<GrupoResumen>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT g."Id", g."Nombre", g."Descripcion", g."Imagen",
                  (SELECT count(*)::int FROM "GrupoMiembros" t WHERE t."GrupoId" = g."Id") AS "CantidadMiembros",
                  m."Rol" AS "MiRol",
                  (SELECT x."Texto" FROM "Mensajes" x WHERE x."GrupoId" = m."GrupoId"
                   ORDER BY x."Id" DESC LIMIT 1) AS "UltimoMensaje",
                  (SELECT x."EnviadoEn" FROM "Mensajes" x WHERE x."GrupoId" = m."GrupoId"
                   ORDER BY x."Id" DESC LIMIT 1) AS "UltimoMensajeEn"
           FROM "GrupoMiembros" m
           JOIN "Grupos" g ON g."Id" = m."GrupoId"
           WHERE m."EstudianteId" = $1"#,
    )
    .bind(estudiante_id)
    .fetch_all(pool)
    .await
}

pub async fn por_id(pool: &PgPool, id: i32) -> Result<Option<Grupo>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT "Id", "EscuelaId", "Nombre", "Descripcion", "Imagen", "CreadorId", "MiembrosPuedenEditar"
           FROM "Grupos" WHERE "Id" = $1"#,
    )
    .bind(id)
    .fetch_optional(pool)
    .await
}

/// Integrantes del grupo con los datos de cada alumno, por id de alumno (el orden en que EF llena la
/// colección `Miembros`).
pub async fn miembros(pool: &PgPool, grupo_id: i32) -> Result<Vec<Miembro>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT m."EstudianteId", e."NombreCompleto", e."Username", m."Rol", m."UnidoEn",
                  e."ExpoPushToken"
           FROM "GrupoMiembros" m
           JOIN "Estudiantes" e ON e."Id" = m."EstudianteId"
           WHERE m."GrupoId" = $1
           ORDER BY m."EstudianteId""#,
    )
    .bind(grupo_id)
    .fetch_all(pool)
    .await
}

/// Datos de un grupo nuevo.
pub struct NuevoGrupo<'a> {
    pub escuela_id: i32,
    pub nombre: &'a str,
    pub descripcion: &'a str,
    pub imagen: Option<&'a str>,
    pub creador_id: i32,
    pub ahora: DateTime<Utc>,
}

/// Crea el grupo con su creador como primer integrante y devuelve el id.
pub async fn crear(conn: &mut PgConnection, g: &NuevoGrupo<'_>) -> Result<i32, sqlx::Error> {
    let id: i32 = sqlx::query_scalar(
        r#"INSERT INTO "Grupos" ("EscuelaId", "Nombre", "Descripcion", "Imagen", "CreadorId",
                                 "MiembrosPuedenEditar", "CreadoEn")
           VALUES ($1, $2, $3, $4, $5, false, $6)
           RETURNING "Id""#,
    )
    .bind(g.escuela_id)
    .bind(g.nombre)
    .bind(g.descripcion)
    .bind(g.imagen)
    .bind(g.creador_id)
    .bind(g.ahora)
    .fetch_one(&mut *conn)
    .await?;
    sqlx::query(
        r#"INSERT INTO "GrupoMiembros" ("GrupoId", "EstudianteId", "Rol", "UnidoEn")
           VALUES ($1, $2, $3, $4)"#,
    )
    .bind(id)
    .bind(g.creador_id)
    .bind(RolGrupo::Creador.como_texto())
    .bind(g.ahora)
    .execute(&mut *conn)
    .await?;
    Ok(id)
}

/// Guarda nombre, descripción e imagen.
pub async fn guardar_datos(pool: &PgPool, g: &Grupo) -> Result<(), sqlx::Error> {
    sqlx::query(
        r#"UPDATE "Grupos" SET "Nombre" = $2, "Descripcion" = $3, "Imagen" = $4 WHERE "Id" = $1"#,
    )
    .bind(g.id)
    .bind(&g.nombre)
    .bind(&g.descripcion)
    .bind(&g.imagen)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn guardar_permiso(
    pool: &PgPool,
    id: i32,
    miembros_pueden_editar: bool,
) -> Result<(), sqlx::Error> {
    sqlx::query(r#"UPDATE "Grupos" SET "MiembrosPuedenEditar" = $2 WHERE "Id" = $1"#)
        .bind(id)
        .bind(miembros_pueden_editar)
        .execute(pool)
        .await?;
    Ok(())
}

/// Un alumno activo, buscado por usuario para sumarlo a un grupo.
#[derive(Debug, Clone, FromRow)]
#[sqlx(rename_all = "PascalCase")]
pub struct Candidato {
    pub id: i32,
    pub escuela_id: i32,
    pub nombre_completo: String,
    pub username: String,
    pub expo_push_token: Option<String>,
}

pub async fn alumno_activo_por_username(
    pool: &PgPool,
    username: &str,
) -> Result<Option<Candidato>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT "Id", "EscuelaId", "NombreCompleto", "Username", "ExpoPushToken"
           FROM "Estudiantes" WHERE "Username" = $1 AND "Activo"
           LIMIT 1"#,
    )
    .bind(username)
    .fetch_optional(pool)
    .await
}

/// Suma un integrante con rol Miembro. Devuelve `false` si ya estaba (otro pedido lo sumó antes).
pub async fn agregar_miembro(
    pool: &PgPool,
    grupo_id: i32,
    estudiante_id: i32,
    ahora: DateTime<Utc>,
) -> Result<bool, sqlx::Error> {
    sqlx::query(
        r#"INSERT INTO "GrupoMiembros" ("GrupoId", "EstudianteId", "Rol", "UnidoEn")
           VALUES ($1, $2, $3, $4)
           ON CONFLICT ("GrupoId", "EstudianteId") DO NOTHING"#,
    )
    .bind(grupo_id)
    .bind(estudiante_id)
    .bind(RolGrupo::Miembro.como_texto())
    .bind(ahora)
    .execute(pool)
    .await
    .map(|r| r.rows_affected() == 1)
}

pub async fn quitar_miembro(
    pool: &PgPool,
    grupo_id: i32,
    estudiante_id: i32,
) -> Result<(), sqlx::Error> {
    sqlx::query(r#"DELETE FROM "GrupoMiembros" WHERE "GrupoId" = $1 AND "EstudianteId" = $2"#)
        .bind(grupo_id)
        .bind(estudiante_id)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn cambiar_rol(
    pool: &PgPool,
    grupo_id: i32,
    estudiante_id: i32,
    rol: RolGrupo,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        r#"UPDATE "GrupoMiembros" SET "Rol" = $3 WHERE "GrupoId" = $1 AND "EstudianteId" = $2"#,
    )
    .bind(grupo_id)
    .bind(estudiante_id)
    .bind(rol.como_texto())
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn es_miembro(
    pool: &PgPool,
    grupo_id: i32,
    estudiante_id: i32,
) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(
        r#"SELECT EXISTS (SELECT 1 FROM "GrupoMiembros" WHERE "GrupoId" = $1 AND "EstudianteId" = $2)"#,
    )
    .bind(grupo_id)
    .bind(estudiante_id)
    .fetch_one(pool)
    .await
}

/// Los últimos 100 mensajes del grupo (después de `despues_de`, si viene), del más nuevo al más viejo.
pub async fn mensajes(
    pool: &PgPool,
    grupo_id: i32,
    despues_de: Option<i64>,
) -> Result<Vec<Mensaje>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT m."Id", m."AutorId", e."NombreCompleto" AS "Autor", m."Texto", m."EnviadoEn"
           FROM "Mensajes" m
           JOIN "Estudiantes" e ON e."Id" = m."AutorId"
           WHERE m."GrupoId" = $1 AND ($2::bigint IS NULL OR m."Id" > $2)
           ORDER BY m."Id" DESC
           LIMIT 100"#,
    )
    .bind(grupo_id)
    .bind(despues_de)
    .fetch_all(pool)
    .await
}

pub async fn insertar_mensaje(
    pool: &PgPool,
    grupo_id: i32,
    autor_id: i32,
    texto: &str,
    ahora: DateTime<Utc>,
) -> Result<i64, sqlx::Error> {
    sqlx::query_scalar(
        r#"INSERT INTO "Mensajes" ("GrupoId", "AutorId", "Texto", "EnviadoEn")
           VALUES ($1, $2, $3, $4)
           RETURNING "Id""#,
    )
    .bind(grupo_id)
    .bind(autor_id)
    .bind(texto)
    .bind(ahora)
    .fetch_one(pool)
    .await
}

// ---------- moderación del panel de administración ----------

/// Todos los grupos, del más nuevo al más viejo, con su escuela y cuántos integrantes y mensajes tienen.
pub async fn del_panel(pool: &PgPool) -> Result<Vec<GrupoDelPanel>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT g."Id", g."Nombre", g."Descripcion", g."EscuelaId", (
               SELECT e."Nombre"
               FROM "Escuelas" AS e
               WHERE e."Id" = g."EscuelaId"
               LIMIT 1) AS "Escuela", (
               SELECT count(*)::int
               FROM "GrupoMiembros" AS g0
               WHERE g."Id" = g0."GrupoId") AS "Miembros", (
               SELECT count(*)::int
               FROM "Mensajes" AS m
               WHERE m."GrupoId" = g."Id") AS "Mensajes", g."CreadoEn"
           FROM "Grupos" AS g
           ORDER BY g."CreadoEn" DESC"#,
    )
    .fetch_all(pool)
    .await
}

/// Borra un grupo con sus mensajes (los mensajes no tienen clave foránea hacia el grupo; los integrantes
/// se borran en cascada). Devuelve cuántos grupos borró (0 si no existe).
pub async fn borrar(conn: &mut PgConnection, id: i32) -> Result<u64, sqlx::Error> {
    sqlx::query(r#"DELETE FROM "Mensajes" WHERE "GrupoId" = $1"#)
        .bind(id)
        .execute(&mut *conn)
        .await?;
    sqlx::query(r#"DELETE FROM "Grupos" WHERE "Id" = $1"#)
        .bind(id)
        .execute(conn)
        .await
        .map(|r| r.rows_affected())
}
