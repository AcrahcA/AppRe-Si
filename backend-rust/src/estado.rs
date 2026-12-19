use std::path::PathBuf;
use std::sync::Arc;

use sqlx::PgPool;

use crate::config::Config;
use crate::middleware::limite::Limites;
use crate::services::push::Push;
use crate::services::vision::Vision;

/// Lo que comparten todos los pedidos: el pool de PostgreSQL, la configuración, los límites de frecuencia,
/// el proveedor de visión artificial, las notificaciones push y la carpeta del sitio web.
#[derive(Clone)]
pub struct EstadoApp {
    pub pool: PgPool,
    pub config: Arc<Config>,
    pub limites: Arc<Limites>,
    pub vision: Arc<Vision>,
    pub push: Arc<Push>,
    /// La carpeta del sitio web, si al armar el router tenía su `index.html` (como `HayCarpeta` en C#,
    /// se decide al arrancar). Sin sitio, las rutas que no son de la API dan 404.
    pub sitio: Option<Arc<PathBuf>>,
}

impl EstadoApp {
    pub fn new(pool: PgPool, config: Config) -> Self {
        Self {
            pool,
            vision: Arc::new(Vision::desde_config(&config)),
            push: Arc::new(Push::new(config.expo_token.clone())),
            config: Arc::new(config),
            limites: Arc::new(Limites::new()),
            sitio: None,
        }
    }
}
