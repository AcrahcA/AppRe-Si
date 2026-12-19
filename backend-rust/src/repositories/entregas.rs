//! Consultas SQL de entregas. Todas son parametrizadas ($1, $2…): nunca se arma SQL con texto del pedido.

use chrono::{DateTime, Utc};
use sqlx::{PgConnection, PgPool};

use crate::models::panel::EntregaDelPanel;
use crate::models::{Entrega, EstadoEntrega};

/// Consulta de entregas con la ubicación del tacho del canje, más la condición `$donde`. Es una macro
/// para que el SQL quede fijo en el programa (SQLx no acepta SQL armado en tiempo de ejecución).
macro_rules! seleccion_entrega {
    ($donde:literal) => {
        concat!(
            r#"SELECT e."Id", e."FechaHora", e."FotoPath", e."Estado", e."MaterialDetectado",
                      e."ConfianzaIA", e."MotivoRechazo", e."MetodoValidacion", e."FechaCanje",
                      e."ExpiraEn", e."XpOtorgada", t."Ubicacion" AS "TachoUbicacion"
               FROM "Entregas" e
               LEFT JOIN "Tachos" t ON t."Id" = e."TachoId"
               WHERE "#,
            $donde
        )
    };
}

/// Datos de una entrega nueva (todavía sin análisis de la IA ni canje).
pub struct NuevaEntrega<'a> {
    pub estudiante_id: i32,
    pub escuela_id: i32,
    pub recreo_id: Option<i32>,
    pub fecha_hora: DateTime<Utc>,
    pub estado: EstadoEntrega,
    pub foto_path: Option<&'a str>,
    pub motivo_rechazo: Option<&'a str>,
}

/// Resultado del análisis de la IA que se guarda en la entrega.
pub struct Analisis<'a> {
    pub estado: EstadoEntrega,
    pub material: Option<&'a str>,
    pub confianza: f64,
    pub motivo_rechazo: Option<&'a str>,
    pub expira_en: Option<DateTime<Utc>>,
}

/// Fechas (UTC) de los canjes de un alumno desde `desde` inclusive.
pub async fn fechas_de_canje_desde(
    pool: &PgPool,
    estudiante_id: i32,
    desde: DateTime<Utc>,
) -> Result<Vec<DateTime<Utc>>, sqlx::Error> {
    sqlx::query_scalar(
        r#"SELECT "FechaCanje"
           FROM "Entregas"
           WHERE "EstudianteId" = $1 AND "Estado" = $2 AND "FechaCanje" >= $3"#,
    )
    .bind(estudiante_id)
    .bind(EstadoEntrega::Canjeado.como_texto())
    .bind(desde)
    .fetch_all(pool)
    .await
}

/// Entregas de un alumno pendientes de canje que todavía no vencieron a la hora `ahora`.
pub async fn pendientes_vigentes(
    pool: &PgPool,
    estudiante_id: i32,
    ahora: DateTime<Utc>,
) -> Result<i64, sqlx::Error> {
    sqlx::query_scalar(
        r#"SELECT COUNT(*)
           FROM "Entregas"
           WHERE "EstudianteId" = $1 AND "Estado" = $2 AND "ExpiraEn" > $3"#,
    )
    .bind(estudiante_id)
    .bind(EstadoEntrega::Pendiente.como_texto())
    .bind(ahora)
    .fetch_one(pool)
    .await
}

/// Entregas de un alumno en estado pendiente (vencidas o no).
pub async fn contar_pendientes(pool: &PgPool, estudiante_id: i32) -> Result<i64, sqlx::Error> {
    sqlx::query_scalar(
        r#"SELECT COUNT(*) FROM "Entregas" WHERE "EstudianteId" = $1 AND "Estado" = $2"#,
    )
    .bind(estudiante_id)
    .bind(EstadoEntrega::Pendiente.como_texto())
    .fetch_one(pool)
    .await
}

/// Rechaza, con `motivo`, las entregas pendientes del alumno cuyo plazo de canje venció antes de `ahora`.
pub async fn expirar_pendientes(
    pool: &PgPool,
    estudiante_id: i32,
    motivo: &str,
    ahora: DateTime<Utc>,
) -> Result<u64, sqlx::Error> {
    sqlx::query(
        r#"UPDATE "Entregas" SET "Estado" = $3, "MotivoRechazo" = $4
           WHERE "EstudianteId" = $1 AND "Estado" = $2 AND "ExpiraEn" < $5"#,
    )
    .bind(estudiante_id)
    .bind(EstadoEntrega::Pendiente.como_texto())
    .bind(EstadoEntrega::Rechazado.como_texto())
    .bind(motivo)
    .bind(ahora)
    .execute(pool)
    .await
    .map(|r| r.rows_affected())
}

/// Historial del alumno, de la más nueva a la más vieja (hasta 200), opcionalmente de un solo estado.
pub async fn historial(
    pool: &PgPool,
    estudiante_id: i32,
    estado: Option<EstadoEntrega>,
) -> Result<Vec<Entrega>, sqlx::Error> {
    sqlx::query_as(seleccion_entrega!(
        r#"e."EstudianteId" = $1 AND ($2::text IS NULL OR e."Estado" = $2)
           ORDER BY e."FechaHora" DESC
           LIMIT 200"#
    ))
    .bind(estudiante_id)
    .bind(estado.map(EstadoEntrega::como_texto))
    .fetch_all(pool)
    .await
}

/// Una entrega, sólo si es del alumno.
pub async fn de_estudiante(
    pool: &PgPool,
    id: i32,
    estudiante_id: i32,
) -> Result<Option<Entrega>, sqlx::Error> {
    sqlx::query_as(seleccion_entrega!(
        r#"e."Id" = $1 AND e."EstudianteId" = $2"#
    ))
    .bind(id)
    .bind(estudiante_id)
    .fetch_optional(pool)
    .await
}

/// Como `de_estudiante`, pero bloquea la fila hasta el final de la transacción: dos canjes a la vez de la
/// misma entrega no pueden darle la experiencia dos veces.
pub async fn de_estudiante_para_canje(
    conn: &mut PgConnection,
    id: i32,
    estudiante_id: i32,
) -> Result<Option<Entrega>, sqlx::Error> {
    sqlx::query_as(seleccion_entrega!(
        r#"e."Id" = $1 AND e."EstudianteId" = $2 FOR UPDATE OF e"#
    ))
    .bind(id)
    .bind(estudiante_id)
    .fetch_optional(conn)
    .await
}

/// Guarda una entrega nueva y devuelve su id.
pub async fn insertar(pool: &PgPool, nueva: &NuevaEntrega<'_>) -> Result<i32, sqlx::Error> {
    sqlx::query_scalar(
        r#"INSERT INTO "Entregas" ("EstudianteId", "EscuelaId", "RecreoId", "FechaHora", "FotoPath",
                                   "Estado", "MotivoRechazo", "XpOtorgada")
           VALUES ($1, $2, $3, $4, $5, $6, $7, 0)
           RETURNING "Id""#,
    )
    .bind(nueva.estudiante_id)
    .bind(nueva.escuela_id)
    .bind(nueva.recreo_id)
    .bind(nueva.fecha_hora)
    .bind(nueva.foto_path)
    .bind(nueva.estado.como_texto())
    .bind(nueva.motivo_rechazo)
    .fetch_one(pool)
    .await
}

/// Guarda el resultado del análisis de la IA.
pub async fn guardar_analisis(
    pool: &PgPool,
    id: i32,
    analisis: &Analisis<'_>,
) -> Result<u64, sqlx::Error> {
    sqlx::query(
        r#"UPDATE "Entregas"
           SET "Estado" = $2, "MaterialDetectado" = $3, "ConfianzaIA" = $4, "MotivoRechazo" = $5,
               "ExpiraEn" = $6
           WHERE "Id" = $1"#,
    )
    .bind(id)
    .bind(analisis.estado.como_texto())
    .bind(analisis.material)
    .bind(analisis.confianza)
    .bind(analisis.motivo_rechazo)
    .bind(analisis.expira_en)
    .execute(pool)
    .await
    .map(|r| r.rows_affected())
}

/// Rechaza una entrega pendiente (por ejemplo, porque venció el plazo para canjearla).
pub async fn rechazar(conn: &mut PgConnection, id: i32, motivo: &str) -> Result<u64, sqlx::Error> {
    sqlx::query(r#"UPDATE "Entregas" SET "Estado" = $2, "MotivoRechazo" = $3 WHERE "Id" = $1"#)
        .bind(id)
        .bind(EstadoEntrega::Rechazado.como_texto())
        .bind(motivo)
        .execute(conn)
        .await
        .map(|r| r.rows_affected())
}

/// Marca una entrega como canjeada en el tacho `tacho_id`.
pub async fn canjear(
    conn: &mut PgConnection,
    id: i32,
    tacho_id: i32,
    metodo: &str,
    fecha_canje: DateTime<Utc>,
    xp: i32,
) -> Result<u64, sqlx::Error> {
    sqlx::query(
        r#"UPDATE "Entregas"
           SET "Estado" = $2, "TachoId" = $3, "MetodoValidacion" = $4, "FechaCanje" = $5,
               "XpOtorgada" = $6
           WHERE "Id" = $1"#,
    )
    .bind(id)
    .bind(EstadoEntrega::Canjeado.como_texto())
    .bind(tacho_id)
    .bind(metodo)
    .bind(fecha_canje)
    .bind(xp)
    .execute(conn)
    .await
    .map(|r| r.rows_affected())
}

// ---------- auditoría del panel de administración ----------

/// Filtros de la auditoría: escuela y estado (cada uno opcional).
pub struct FiltroAuditoria<'a> {
    pub escuela_id: Option<i32>,
    pub estado: Option<&'a str>,
}

/// Una página (50) de la auditoría, de la más nueva a la más vieja, con la condición `$donde` sobre `e`.
/// Copia la forma de la consulta de EF en C# (primero la página, después el alumno y el tacho).
macro_rules! pagina_de_auditoria {
    ($donde:literal, $desde:literal) => {
        concat!(
            r#"SELECT e0."Id", e0."FechaHora", e0."Estado", e0."MaterialDetectado", e0."ConfianzaIA",
                      e0."MotivoRechazo", e0."FotoPath", e1."NombreCompleto" AS "Estudiante",
                      e1."Username" AS "Usuario",
                      t."Ubicacion" AS "Tacho",
                      e0."MetodoValidacion", e0."FechaCanje", e0."XpOtorgada"
               FROM (
                   SELECT e."Id", e."ConfianzaIA", e."EscuelaId", e."Estado", e."EstudianteId",
                          e."ExpiraEn", e."FechaCanje", e."FechaHora", e."FotoPath",
                          e."MaterialDetectado", e."MetodoValidacion", e."MotivoRechazo",
                          e."RecreoId", e."TachoId", e."XpOtorgada"
                   FROM "Entregas" AS e"#,
            $donde,
            r#"
                   ORDER BY e."FechaHora" DESC
                   LIMIT 50 OFFSET "#,
            $desde,
            r#"
               ) AS e0
               INNER JOIN "Estudiantes" AS e1 ON e0."EstudianteId" = e1."Id"
               LEFT JOIN "Tachos" AS t ON e0."TachoId" = t."Id"
               ORDER BY e0."FechaHora" DESC"#
        )
    };
}

macro_rules! cuenta_de_auditoria {
    ($donde:literal) => {
        concat!(r#"SELECT count(*)::int FROM "Entregas" AS e"#, $donde)
    };
}

/// Cuántas entregas pasan los filtros.
pub async fn contar_auditoria(pool: &PgPool, f: &FiltroAuditoria<'_>) -> Result<i32, sqlx::Error> {
    match (f.escuela_id, f.estado) {
        (None, None) => {
            sqlx::query_scalar(cuenta_de_auditoria!(""))
                .fetch_one(pool)
                .await
        }
        (Some(id), None) => {
            sqlx::query_scalar(cuenta_de_auditoria!(r#" WHERE e."EscuelaId" = $1"#))
                .bind(id)
                .fetch_one(pool)
                .await
        }
        (None, Some(estado)) => {
            sqlx::query_scalar(cuenta_de_auditoria!(r#" WHERE e."Estado" = $1"#))
                .bind(estado)
                .fetch_one(pool)
                .await
        }
        (Some(id), Some(estado)) => {
            sqlx::query_scalar(cuenta_de_auditoria!(
                r#" WHERE e."EscuelaId" = $1 AND e."Estado" = $2"#
            ))
            .bind(id)
            .bind(estado)
            .fetch_one(pool)
            .await
        }
    }
}

/// Las 50 entregas desde la posición `desde` (puede ser negativa: PostgreSQL da error, como en C#).
pub async fn pagina_de_auditoria(
    pool: &PgPool,
    f: &FiltroAuditoria<'_>,
    desde: i32,
) -> Result<Vec<EntregaDelPanel>, sqlx::Error> {
    match (f.escuela_id, f.estado) {
        (None, None) => {
            sqlx::query_as(pagina_de_auditoria!("", "$1"))
                .bind(desde)
                .fetch_all(pool)
                .await
        }
        (Some(id), None) => {
            sqlx::query_as(pagina_de_auditoria!(
                r#"
                   WHERE e."EscuelaId" = $1"#,
                "$2"
            ))
            .bind(id)
            .bind(desde)
            .fetch_all(pool)
            .await
        }
        (None, Some(estado)) => {
            sqlx::query_as(pagina_de_auditoria!(
                r#"
                   WHERE e."Estado" = $1"#,
                "$2"
            ))
            .bind(estado)
            .bind(desde)
            .fetch_all(pool)
            .await
        }
        (Some(id), Some(estado)) => {
            sqlx::query_as(pagina_de_auditoria!(
                r#"
                   WHERE e."EscuelaId" = $1 AND e."Estado" = $2"#,
                "$3"
            ))
            .bind(id)
            .bind(estado)
            .bind(desde)
            .fetch_all(pool)
            .await
        }
    }
}
