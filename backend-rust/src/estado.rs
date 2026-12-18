use std::sync::Arc;

use sqlx::PgPool;

use crate::config::Config;
use crate::middleware::limite::Limites;

/// Lo que comparten todos los pedidos: el pool de PostgreSQL, la configuración y los límites de frecuencia.
#[derive(Clone)]
pub struct EstadoApp {
    pub pool: PgPool,
    pub config: Arc<Config>,
    pub limites: Arc<Limites>,
}

impl EstadoApp {
    pub fn new(pool: PgPool, config: Config) -> Self {
        Self {
            pool,
            config: Arc::new(config),
            limites: Arc::new(Limites::new()),
        }
    }
}
