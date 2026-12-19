//! Consultas SQL de usuarios. Todas son parametrizadas ($1, $2…): nunca se arma SQL con texto del pedido.

use chrono::NaiveDate;
use sqlx::{FromRow, PgConnection, PgExecutor, PgPool};

use crate::models::panel::EstudianteDelPanel;
use crate::models::{Administrador, Estudiante};

/// Consulta de un alumno con los nombres de su escuela y su curso, más la condición `$donde`.
/// Es una macro para que el SQL quede fijo en el programa (SQLx no acepta SQL armado en tiempo de ejecución).
macro_rules! seleccion_estudiante {
    ($donde:literal) => {
        concat!(
            r#"SELECT e."Id", e."NombreCompleto", e."Username", e."PasswordHash", e."EscuelaId",
                      e."CursoId", e."Turno", e."XpBanco", e."TotalReciclajes", e."RachaActual",
                      e."RachaMaxima", e."UltimoDiaRacha", e."VidasRacha", e."AvatarBaseId",
                      e."AvatarActivoId", e."TemaPreferido", e."Activo",
                      esc."Nombre" AS "EscuelaNombre", c."Nombre" AS "CursoNombre"
               FROM "Estudiantes" e
               JOIN "Escuelas" esc ON esc."Id" = e."EscuelaId"
               JOIN "Cursos" c ON c."Id" = e."CursoId"
               WHERE "#,
            $donde
        )
    };
}

/// El alumno con su fila bloqueada hasta el final de la transacción (para gastar XP del banco sin que
/// dos pedidos a la vez la gasten dos veces).
pub async fn estudiante_para_actualizar(
    conn: &mut PgConnection,
    id: i32,
) -> Result<Option<Estudiante>, sqlx::Error> {
    sqlx::query_as(seleccion_estudiante!(r#"e."Id" = $1 FOR UPDATE OF e"#))
        .bind(id)
        .fetch_optional(conn)
        .await
}

pub async fn guardar_xp_banco(
    conn: &mut PgConnection,
    id: i32,
    xp_banco: i32,
) -> Result<(), sqlx::Error> {
    sqlx::query(r#"UPDATE "Estudiantes" SET "XpBanco" = $2 WHERE "Id" = $1"#)
        .bind(id)
        .bind(xp_banco)
        .execute(conn)
        .await?;
    Ok(())
}

/// Un curso con los datos de su escuela, para validar el registro.
#[derive(Debug, FromRow)]
pub struct CursoDeEscuela {
    pub curso: String,
    pub escuela: String,
    pub escuela_activa: bool,
}

/// Datos para crear un alumno (la contraseña ya viene hasheada).
pub struct NuevoEstudiante<'a> {
    pub nombre_completo: &'a str,
    pub username: &'a str,
    pub password_hash: &'a str,
    pub escuela_id: i32,
    pub curso_id: i32,
    pub turno: &'a str,
    pub avatar_id: i32,
}

pub async fn estudiante_por_username(
    pool: &PgPool,
    username: &str,
) -> Result<Option<Estudiante>, sqlx::Error> {
    sqlx::query_as(seleccion_estudiante!(r#"e."Username" = $1"#))
        .bind(username)
        .fetch_optional(pool)
        .await
}

pub async fn estudiante_por_id(pool: &PgPool, id: i32) -> Result<Option<Estudiante>, sqlx::Error> {
    sqlx::query_as(seleccion_estudiante!(r#"e."Id" = $1"#))
        .bind(id)
        .fetch_optional(pool)
        .await
}

/// Guarda el token de notificaciones push de Expo. Devuelve cuántas filas cambió (0 si el alumno no existe).
pub async fn guardar_push_token(pool: &PgPool, id: i32, token: &str) -> Result<u64, sqlx::Error> {
    let r = sqlx::query(r#"UPDATE "Estudiantes" SET "ExpoPushToken" = $1 WHERE "Id" = $2"#)
        .bind(token)
        .bind(id)
        .execute(pool)
        .await?;
    Ok(r.rows_affected())
}

/// Guarda el tema preferido (claro, oscuro o sistema). Devuelve cuántas filas cambió.
pub async fn guardar_tema(pool: &PgPool, id: i32, tema: &str) -> Result<u64, sqlx::Error> {
    let r = sqlx::query(r#"UPDATE "Estudiantes" SET "TemaPreferido" = $1 WHERE "Id" = $2"#)
        .bind(tema)
        .bind(id)
        .execute(pool)
        .await?;
    Ok(r.rows_affected())
}

/// Escuela y turno de un alumno (lo que decide si está en el recreo).
#[derive(Debug, FromRow)]
pub struct EscuelaYTurno {
    #[sqlx(rename = "EscuelaId")]
    pub escuela_id: i32,
    #[sqlx(rename = "Turno")]
    pub turno: String,
}

pub async fn escuela_y_turno(pool: &PgPool, id: i32) -> Result<Option<EscuelaYTurno>, sqlx::Error> {
    sqlx::query_as(r#"SELECT "EscuelaId", "Turno" FROM "Estudiantes" WHERE "Id" = $1"#)
        .bind(id)
        .fetch_optional(pool)
        .await
}

/// Lo que cambia en el alumno al canjear una entrega: experiencia, reciclajes y racha.
#[derive(Debug, Clone, FromRow)]
#[sqlx(rename_all = "PascalCase")]
pub struct ProgresoAlumno {
    pub escuela_id: i32,
    pub xp_banco: i32,
    pub total_reciclajes: i32,
    pub racha_actual: i32,
    pub racha_maxima: i32,
    pub vidas_racha: i32,
    pub ultimo_dia_racha: Option<NaiveDate>,
}

/// Progreso del alumno, con la fila bloqueada hasta el final de la transacción (dos canjes a la vez no
/// pisan la experiencia ni la racha que suma el otro).
pub async fn progreso_para_actualizar(
    conn: &mut PgConnection,
    id: i32,
) -> Result<Option<ProgresoAlumno>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT "EscuelaId", "XpBanco", "TotalReciclajes", "RachaActual", "RachaMaxima",
                  "VidasRacha", "UltimoDiaRacha"
           FROM "Estudiantes" WHERE "Id" = $1
           FOR UPDATE"#,
    )
    .bind(id)
    .fetch_optional(conn)
    .await
}

pub async fn guardar_progreso(
    conn: &mut PgConnection,
    id: i32,
    progreso: &ProgresoAlumno,
) -> Result<u64, sqlx::Error> {
    sqlx::query(
        r#"UPDATE "Estudiantes"
           SET "XpBanco" = $2, "TotalReciclajes" = $3, "RachaActual" = $4, "RachaMaxima" = $5,
               "VidasRacha" = $6, "UltimoDiaRacha" = $7
           WHERE "Id" = $1"#,
    )
    .bind(id)
    .bind(progreso.xp_banco)
    .bind(progreso.total_reciclajes)
    .bind(progreso.racha_actual)
    .bind(progreso.racha_maxima)
    .bind(progreso.vidas_racha)
    .bind(progreso.ultimo_dia_racha)
    .execute(conn)
    .await
    .map(|r| r.rows_affected())
}

pub async fn username_existe(pool: &PgPool, username: &str) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Estudiantes" WHERE "Username" = $1)"#)
        .bind(username)
        .fetch_one(pool)
        .await
}

pub async fn curso_de_escuela(
    pool: &PgPool,
    curso_id: i32,
    escuela_id: i32,
) -> Result<Option<CursoDeEscuela>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT c."Nombre" AS curso, e."Nombre" AS escuela, e."Activa" AS escuela_activa
           FROM "Cursos" c
           JOIN "Escuelas" e ON e."Id" = c."EscuelaId"
           WHERE c."Id" = $1 AND c."EscuelaId" = $2"#,
    )
    .bind(curso_id)
    .bind(escuela_id)
    .fetch_optional(pool)
    .await
}

pub async fn avatar_activo_existe(pool: &PgPool, avatar_id: i32) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Avatares" WHERE "Id" = $1 AND "Activo")"#)
        .bind(avatar_id)
        .fetch_one(pool)
        .await
}

/// Inserta el alumno con todo en cero. Se usa dentro de una transacción.
pub async fn crear_estudiante(
    conexion: &mut PgConnection,
    nuevo: &NuevoEstudiante<'_>,
) -> Result<i32, sqlx::Error> {
    sqlx::query_scalar(
        r#"INSERT INTO "Estudiantes"
             ("NombreCompleto", "Username", "PasswordHash", "EscuelaId", "CursoId", "Turno",
              "XpBanco", "TotalReciclajes", "RachaActual", "RachaMaxima", "UltimoDiaRacha",
              "VidasRacha", "AvatarBaseId", "AvatarActivoId", "ExpoPushToken", "TemaPreferido",
              "Activo", "CreadoEn")
           VALUES ($1, $2, $3, $4, $5, $6, 0, 0, 0, 0, NULL, 0, $7, NULL, NULL, NULL, TRUE, now())
           RETURNING "Id""#,
    )
    .bind(nuevo.nombre_completo)
    .bind(nuevo.username)
    .bind(nuevo.password_hash)
    .bind(nuevo.escuela_id)
    .bind(nuevo.curso_id)
    .bind(nuevo.turno)
    .bind(nuevo.avatar_id)
    .fetch_one(conexion)
    .await
}

/// Agrega el avatar a la colección del alumno (nivel 1, sin XP invertida) y devuelve el id de esa fila.
pub async fn agregar_avatar_a_coleccion(
    conexion: &mut PgConnection,
    estudiante_id: i32,
    avatar_id: i32,
) -> Result<i32, sqlx::Error> {
    sqlx::query_scalar(
        r#"INSERT INTO "EstudianteAvatares"
             ("EstudianteId", "AvatarId", "Nivel", "XpEnNivel", "XpTotalInvertida", "DesbloqueadoEn")
           VALUES ($1, $2, 1, 0, 0, now())
           RETURNING "Id""#,
    )
    .bind(estudiante_id)
    .bind(avatar_id)
    .fetch_one(conexion)
    .await
}

pub async fn fijar_avatar_activo(
    conexion: &mut PgConnection,
    estudiante_id: i32,
    coleccion_id: i32,
) -> Result<(), sqlx::Error> {
    sqlx::query(r#"UPDATE "Estudiantes" SET "AvatarActivoId" = $1 WHERE "Id" = $2"#)
        .bind(coleccion_id)
        .bind(estudiante_id)
        .execute(conexion)
        .await?;
    Ok(())
}

pub async fn administrador_por_username(
    pool: &PgPool,
    username: &str,
) -> Result<Option<Administrador>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT "Id", "Username", "PasswordHash", "Nombre" FROM "Administradores" WHERE "Username" = $1"#,
    )
    .bind(username)
    .fetch_optional(pool)
    .await
}

/// ¿Existe el administrador? (el inicial sólo se crea si no existe).
pub async fn administrador_existe<'e>(
    ejecutor: impl PgExecutor<'e>,
    username: &str,
) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(
        r#"SELECT EXISTS (SELECT 1 FROM "Administradores" AS a WHERE a."Username" = $1)"#,
    )
    .bind(username)
    .fetch_one(ejecutor)
    .await
}

/// Crea un administrador y devuelve su id.
pub async fn crear_administrador<'e>(
    ejecutor: impl PgExecutor<'e>,
    username: &str,
    nombre: &str,
    hash: &str,
) -> Result<i32, sqlx::Error> {
    sqlx::query_scalar(
        r#"INSERT INTO "Administradores" ("Nombre", "PasswordHash", "Username")
           VALUES ($1, $2, $3)
           RETURNING "Id""#,
    )
    .bind(nombre)
    .bind(hash)
    .bind(username)
    .fetch_one(ejecutor)
    .await
}

pub async fn administrador_por_id(
    pool: &PgPool,
    id: i32,
) -> Result<Option<Administrador>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT "Id", "Username", "PasswordHash", "Nombre" FROM "Administradores" WHERE "Id" = $1"#,
    )
    .bind(id)
    .fetch_optional(pool)
    .await
}

// ---------- panel de administración ----------

/// Lista de alumnos del panel (hasta 500, por nombre), con la condición `$donde` sobre `e`. Copia la
/// forma de la consulta de EF en C# (primero los 500, después los nombres de escuela y curso), así las
/// filas empatadas salen en el mismo orden.
macro_rules! lista_de_estudiantes {
    ($donde:literal) => {
        concat!(
            r#"SELECT e0."Id", e0."NombreCompleto", e0."Username", e1."Nombre" AS "Escuela",
                      c."Nombre" AS "Curso", e0."Turno", e0."XpBanco", e0."TotalReciclajes",
                      e0."RachaActual", e0."VidasRacha", e0."Activo", e0."CreadoEn"
               FROM (
                   SELECT e."Id", e."Activo", e."CreadoEn", e."CursoId", e."EscuelaId",
                          e."NombreCompleto", e."RachaActual", e."TotalReciclajes", e."Turno",
                          e."Username", e."VidasRacha", e."XpBanco"
                   FROM "Estudiantes" AS e"#,
            $donde,
            r#"
                   ORDER BY e."NombreCompleto"
                   LIMIT 500
               ) AS e0
               INNER JOIN "Escuelas" AS e1 ON e0."EscuelaId" = e1."Id"
               INNER JOIN "Cursos" AS c ON e0."CursoId" = c."Id"
               ORDER BY e0."NombreCompleto""#
        )
    };
}

/// Alumnos de todas las escuelas o de una, y que contengan `patron` (ILIKE, con `%` alrededor) en el
/// nombre completo o en el usuario. Como `EF.Functions.ILike` de Npgsql, con `ESCAPE ''`: la barra
/// invertida es una letra más (`%` y `_` del texto buscado siguen siendo comodines).
pub async fn del_panel(
    pool: &PgPool,
    escuela_id: Option<i32>,
    patron: Option<&str>,
) -> Result<Vec<EstudianteDelPanel>, sqlx::Error> {
    match (escuela_id, patron) {
        (None, None) => {
            sqlx::query_as(lista_de_estudiantes!(""))
                .fetch_all(pool)
                .await
        }
        (Some(id), None) => {
            sqlx::query_as(lista_de_estudiantes!(
                r#"
                   WHERE e."EscuelaId" = $1"#
            ))
            .bind(id)
            .fetch_all(pool)
            .await
        }
        (None, Some(patron)) => {
            sqlx::query_as(lista_de_estudiantes!(
                r#"
                   WHERE e."NombreCompleto" ILIKE $1 ESCAPE '' OR e."Username" ILIKE $1 ESCAPE ''"#
            ))
            .bind(patron)
            .fetch_all(pool)
            .await
        }
        (Some(id), Some(patron)) => {
            sqlx::query_as(lista_de_estudiantes!(
                r#"
                   WHERE e."EscuelaId" = $1 AND (e."NombreCompleto" ILIKE $2 ESCAPE '' OR e."Username" ILIKE $2 ESCAPE '')"#
            ))
            .bind(id)
            .bind(patron)
            .fetch_all(pool)
            .await
        }
    }
}

pub async fn estudiante_existe(pool: &PgPool, id: i32) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Estudiantes" AS e WHERE e."Id" = $1)"#)
        .bind(id)
        .fetch_one(pool)
        .await
}

/// Activa o desactiva a un alumno; devuelve cuántas filas cambió (0 si no existe).
pub async fn fijar_activo(pool: &PgPool, id: i32, activo: bool) -> Result<u64, sqlx::Error> {
    sqlx::query(r#"UPDATE "Estudiantes" SET "Activo" = $2 WHERE "Id" = $1"#)
        .bind(id)
        .bind(activo)
        .execute(pool)
        .await
        .map(|r| r.rows_affected())
}

/// Cambia el hash de la contraseña de un alumno; devuelve cuántas filas cambió (0 si no existe).
pub async fn cambiar_password(pool: &PgPool, id: i32, hash: &str) -> Result<u64, sqlx::Error> {
    sqlx::query(r#"UPDATE "Estudiantes" SET "PasswordHash" = $2 WHERE "Id" = $1"#)
        .bind(id)
        .bind(hash)
        .execute(pool)
        .await
        .map(|r| r.rows_affected())
}
