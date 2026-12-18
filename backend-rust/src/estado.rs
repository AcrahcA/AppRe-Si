use std::sync::Arc;

use sqlx::PgPool;

use crate::config::Config;

/// Lo que comparten todos los pedidos: el pool de PostgreSQL y la configuración.
#[derive(Clone)]
pub struct EstadoApp {
    pub pool: PgPool,
    pub config: Arc<Config>,
}

impl EstadoApp {
    pub fn new(pool: PgPool, config: Config) -> Self {
        Self {
            pool,
            config: Arc::new(config),
        }
    }
}
