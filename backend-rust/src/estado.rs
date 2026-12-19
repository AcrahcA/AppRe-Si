use std::sync::Arc;

use sqlx::PgPool;

use crate::config::Config;
use crate::middleware::limite::Limites;
use crate::services::push::Push;
use crate::services::vision::Vision;

/// Lo que comparten todos los pedidos: el pool de PostgreSQL, la configuración, los límites de frecuencia,
/// el proveedor de visión artificial y las notificaciones push.
#[derive(Clone)]
pub struct EstadoApp {
    pub pool: PgPool,
    pub config: Arc<Config>,
    pub limites: Arc<Limites>,
    pub vision: Arc<Vision>,
    pub push: Arc<Push>,
}

impl EstadoApp {
    pub fn new(pool: PgPool, config: Config) -> Self {
        Self {
            pool,
            vision: Arc::new(Vision::desde_config(&config)),
            push: Arc::new(Push::new(config.expo_token.clone())),
            config: Arc::new(config),
            limites: Arc::new(Limites::new()),
        }
    }
}
