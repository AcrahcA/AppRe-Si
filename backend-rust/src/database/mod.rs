//! Conexión a PostgreSQL: pool de conexiones, reintentos ante cortes transitorios
//! (frecuentes con bases en la nube como Supabase) y migraciones SQL versionadas.

use std::time::Duration;

use sqlx::migrate::{MigrateError, Migrator};
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use sqlx::{Executor, PgPool};

use crate::config::ConfigBase;

/// Migraciones de `migrations/`, incluidas en el ejecutable al compilar.
pub static MIGRACIONES: Migrator = sqlx::migrate!("./migrations");

/// Mismos reintentos que la API de C#: hasta 3, con 5 segundos de espera como máximo.
const REINTENTOS: u32 = 3;
const ESPERA_MAXIMA: Duration = Duration::from_secs(5);

pub fn opciones(cfg: &ConfigBase) -> PgConnectOptions {
    PgConnectOptions::new()
        .host(&cfg.host)
        .port(cfg.puerto)
        .database(&cfg.base)
        .username(&cfg.usuario)
        .password(&cfg.clave)
        .ssl_mode(cfg.ssl)
        .application_name("resi-api-rust")
}

/// Que PostgreSQL planifique cada consulta con los valores del pedido, como en C#: Npgsql no prepara
/// las consultas, pero sqlx sí, y desde la sexta ejecución PostgreSQL puede pasar a un plan genérico que
/// desempata distinto las filas con el mismo valor en el `ORDER BY` (por ejemplo, dos entregas con la
/// misma fecha en la auditoría del panel).
const PLANES_CON_VALORES: &str = "SET plan_cache_mode = force_custom_plan";

fn opciones_pool(cfg: &ConfigBase) -> PgPoolOptions {
    PgPoolOptions::new()
        .max_connections(cfg.max_conexiones)
        .acquire_timeout(Duration::from_secs(15))
        .idle_timeout(Duration::from_secs(300))
        .after_connect(|conexion, _| {
            Box::pin(async move {
                conexion.execute(PLANES_CON_VALORES).await?;
                Ok(())
            })
        })
}

/// Abre el pool comprobando que la base responde; reintenta si la red falla.
pub async fn conectar(cfg: &ConfigBase) -> Result<PgPool, sqlx::Error> {
    let mut intento = 0;
    loop {
        match opciones_pool(cfg).connect_with(opciones(cfg)).await {
            Ok(pool) => return Ok(pool),
            Err(e) if intento < REINTENTOS && es_transitorio(&e) => {
                intento += 1;
                let espera = ESPERA_MAXIMA.min(Duration::from_secs(1 << intento));
                tracing::warn!(intento, error = %e, "no se pudo conectar a PostgreSQL, reintentando");
                tokio::time::sleep(espera).await;
            }
            Err(e) => return Err(e),
        }
    }
}

/// Pool que no se conecta hasta el primer uso (para probar qué pasa si la base no responde).
pub fn conectar_perezoso(cfg: &ConfigBase) -> PgPool {
    opciones_pool(cfg)
        .acquire_timeout(Duration::from_secs(3))
        .connect_lazy_with(opciones(cfg))
}

/// Cortes de red o del servidor que vale la pena reintentar (no errores de clave o de SQL).
fn es_transitorio(e: &sqlx::Error) -> bool {
    matches!(
        e,
        sqlx::Error::Io(_) | sqlx::Error::PoolTimedOut | sqlx::Error::Tls(_)
    )
}

/// Aplica las migraciones pendientes. Nunca borra ni reinicia tablas: sólo crea lo que falta.
pub async fn migrar(pool: &PgPool) -> Result<(), MigrateError> {
    MIGRACIONES.run(pool).await
}

/// ¿La base responde? (lo usa /api/health).
pub async fn puede_conectar(pool: &PgPool) -> bool {
    sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(pool)
        .await
        .is_ok()
}
