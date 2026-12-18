//! Utilidades compartidas por las pruebas de integración.

#![allow(dead_code)]

use std::path::Path;

use resi_api::config::Config;
use resi_api::{EstadoApp, database};
use sqlx::PgPool;

/// Configuración de pruebas: lee backend-rust/.env y se niega a seguir si la base no es local,
/// para que una prueba nunca pueda tocar la base de producción.
pub fn config() -> Config {
    let _ = dotenvy::from_path(Path::new(env!("CARGO_MANIFEST_DIR")).join(".env"));
    let config = Config::desde_entorno().expect("falta configurar backend-rust/.env");
    let host = config.base.host.as_str();
    assert!(
        matches!(host, "localhost" | "127.0.0.1" | "::1"),
        "Las pruebas sólo corren contra un PostgreSQL local (POSTGRES_HOST={host})"
    );
    config
}

/// Pool conectado a la base local de pruebas, con las migraciones aplicadas.
pub async fn pool(config: &Config) -> PgPool {
    let pool = database::conectar(&config.base)
        .await
        .expect("no se pudo conectar a la base local de pruebas");
    database::migrar(&pool)
        .await
        .expect("fallaron las migraciones");
    pool
}

pub async fn estado() -> EstadoApp {
    let config = config();
    let pool = pool(&config).await;
    EstadoApp::new(pool, config)
}
