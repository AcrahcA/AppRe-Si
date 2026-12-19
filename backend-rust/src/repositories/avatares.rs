//! Consultas SQL de avatares y de la colección de cada alumno.

use sqlx::{PgConnection, PgExecutor, PgPool};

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

// ---------- panel de administración ----------

/// Los datos de un avatar que carga el panel.
pub struct DatosAvatar<'a> {
    pub nombre: &'a str,
    pub clase: &'a str,
    pub clave: &'a str,
    pub descripcion: &'a str,
    pub nombres_etapas: &'a [Option<String>],
    pub costo_desbloqueo: i32,
    pub activo: bool,
}

/// Todo el catálogo (activos e inactivos), por id.
pub async fn todos(pool: &PgPool) -> Result<Vec<Avatar>, sqlx::Error> {
    sqlx::query_as(
        r#"SELECT a."Id", a."Activo", a."Clase", a."Clave", a."CostoDesbloqueo", a."Descripcion",
                  a."Nombre", a."NombresEtapas"
           FROM "Avatares" AS a
           ORDER BY a."Id""#,
    )
    .fetch_all(pool)
    .await
}

pub async fn existe(pool: &PgPool, id: i32) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Avatares" AS a WHERE a."Id" = $1)"#)
        .bind(id)
        .fetch_one(pool)
        .await
}

/// ¿Hay algún avatar? (los datos iniciales sólo se cargan en una base sin avatares).
pub async fn hay_alguno<'e>(ejecutor: impl PgExecutor<'e>) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar(r#"SELECT EXISTS (SELECT 1 FROM "Avatares" AS a)"#)
        .fetch_one(ejecutor)
        .await
}

/// Crea un avatar y devuelve su id.
pub async fn crear<'e>(
    ejecutor: impl PgExecutor<'e>,
    a: &DatosAvatar<'_>,
) -> Result<i32, sqlx::Error> {
    sqlx::query_scalar(
        r#"INSERT INTO "Avatares" ("Activo", "Clase", "Clave", "CostoDesbloqueo", "Descripcion",
                                   "Nombre", "NombresEtapas")
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING "Id""#,
    )
    .bind(a.activo)
    .bind(a.clase)
    .bind(a.clave)
    .bind(a.costo_desbloqueo)
    .bind(a.descripcion)
    .bind(a.nombre)
    .bind(a.nombres_etapas)
    .fetch_one(ejecutor)
    .await
}

/// Cambia los datos de un avatar; devuelve cuántas filas cambió (0 si no existe).
pub async fn editar(pool: &PgPool, id: i32, a: &DatosAvatar<'_>) -> Result<u64, sqlx::Error> {
    sqlx::query(
        r#"UPDATE "Avatares" SET "Activo" = $2, "Clase" = $3, "Clave" = $4, "CostoDesbloqueo" = $5,
                  "Descripcion" = $6, "Nombre" = $7, "NombresEtapas" = $8
           WHERE "Id" = $1"#,
    )
    .bind(id)
    .bind(a.activo)
    .bind(a.clase)
    .bind(a.clave)
    .bind(a.costo_desbloqueo)
    .bind(a.descripcion)
    .bind(a.nombre)
    .bind(a.nombres_etapas)
    .execute(pool)
    .await
    .map(|r| r.rows_affected())
}
