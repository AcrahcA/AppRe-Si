//! Consultas SQL de avatares y de la colección de cada alumno.

use sqlx::PgPool;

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
