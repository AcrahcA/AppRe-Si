//! Consultas SQL de avatares y de la colección de cada alumno.

use sqlx::{PgConnection, PgPool};

use crate::models::{Avatar, EstudianteAvatar};

/// Consulta de la colección (`EstudianteAvatares`) con los datos de cada avatar, más la condición
/// `$donde`. El id de la fila de la colección sale como `ColeccionId`.
macro_rules! seleccion_coleccion {
    ($donde:literal) => {
        concat!(
            r#"SELECT ea."Id" AS "ColeccionId", ea."EstudianteId", ea."AvatarId", ea."Nivel",
                      ea."XpEnNivel", ea."XpTotalInvertida",
                      a."Id", a."Nombre", a."Clase", a."Descripcion", a."Clave", a."NombresEtapas",
                      a."CostoDesbloqueo", a."Activo"
               FROM "EstudianteAvatares" ea
               JOIN "Avatares" a ON a."Id" = ea."AvatarId"
               WHERE "#,
            $donde
        )
    };
}

/// Avatares del catálogo que están activos, por id.
pub async fn activos(pool: &PgPool) -> Result<Vec<Avatar>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT "Id", "Nombre", "Clase", "Descripcion", "Clave", "NombresEtapas",
                  "CostoDesbloqueo", "Activo"
           FROM "Avatares"
           WHERE "Activo"
           ORDER BY "Id""#,
    )
    .fetch_all(pool)
    .await
}

/// Una fila de la colección por su id (como `EstudianteAvatares.FirstOrDefault(x => x.Id == id)` en C#).
pub async fn de_coleccion(
    pool: &PgPool,
    coleccion_id: i32,
) -> Result<Option<EstudianteAvatar>, sqlx::Error> {
    sqlx::query_as(seleccion_coleccion!(r#"ea."Id" = $1"#))
        .bind(coleccion_id)
        .fetch_optional(pool)
        .await
}

/// La colección del alumno, por id de la fila (`OrderBy(x => x.Id)` en C#).
pub async fn coleccion_de(
    pool: &PgPool,
    estudiante_id: i32,
) -> Result<Vec<EstudianteAvatar>, sqlx::Error> {
    sqlx::query_as(seleccion_coleccion!(
        r#"ea."EstudianteId" = $1 ORDER BY ea."Id""#
    ))
    .bind(estudiante_id)
    .fetch_all(pool)
    .await
}

/// Avatares activos que el alumno todavía no tiene. Sin `ORDER BY`, como en C# (el orden de la tabla).
pub async fn bloqueados(pool: &PgPool, tengo: &[i32]) -> Result<Vec<Avatar>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT "Id", "Nombre", "Clase", "Descripcion", "Clave", "NombresEtapas",
                  "CostoDesbloqueo", "Activo"
           FROM "Avatares"
           WHERE "Activo" AND "Id" <> ALL($1)"#,
    )
    .bind(tengo)
    .fetch_all(pool)
    .await
}

/// Un avatar de la colección del alumno, bloqueado hasta el final de la transacción.
pub async fn de_coleccion_para_actualizar(
    conn: &mut PgConnection,
    coleccion_id: i32,
    estudiante_id: i32,
) -> Result<Option<EstudianteAvatar>, sqlx::Error> {
    sqlx::query_as(seleccion_coleccion!(
        r#"ea."Id" = $1 AND ea."EstudianteId" = $2 FOR UPDATE OF ea"#
    ))
    .bind(coleccion_id)
    .bind(estudiante_id)
    .fetch_optional(conn)
    .await
}

pub async fn guardar_progreso(
    conn: &mut PgConnection,
    av: &EstudianteAvatar,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        r#"UPDATE "EstudianteAvatares" SET "Nivel" = $2, "XpEnNivel" = $3, "XpTotalInvertida" = $4
           WHERE "Id" = $1"#,
    )
    .bind(av.id)
    .bind(av.nivel)
    .bind(av.xp_en_nivel)
    .bind(av.xp_total_invertida)
    .execute(conn)
    .await?;
    Ok(())
}

/// ¿La fila de la colección es del alumno?
pub async fn es_de_coleccion(
    pool: &PgPool,
    coleccion_id: i32,
    estudiante_id: i32,
) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(
        r#"SELECT EXISTS (SELECT 1 FROM "EstudianteAvatares" WHERE "Id" = $1 AND "EstudianteId" = $2)"#,
    )
    .bind(coleccion_id)
    .bind(estudiante_id)
    .fetch_one(pool)
    .await
}

/// Un avatar activo del catálogo.
pub async fn activo(conn: &mut PgConnection, id: i32) -> Result<Option<Avatar>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT "Id", "Nombre", "Clase", "Descripcion", "Clave", "NombresEtapas",
                  "CostoDesbloqueo", "Activo"
           FROM "Avatares" WHERE "Id" = $1 AND "Activo""#,
    )
    .bind(id)
    .fetch_optional(conn)
    .await
}

/// ¿El alumno ya tiene ese avatar en la colección?
pub async fn lo_tiene(
    conn: &mut PgConnection,
    estudiante_id: i32,
    avatar_id: i32,
) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(
        r#"SELECT EXISTS (SELECT 1 FROM "EstudianteAvatares" WHERE "EstudianteId" = $1 AND "AvatarId" = $2)"#,
    )
    .bind(estudiante_id)
    .bind(avatar_id)
    .fetch_one(conn)
    .await
}
