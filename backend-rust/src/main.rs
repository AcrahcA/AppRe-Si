use std::net::SocketAddr;
use std::path::Path;

use resi_api::config::Config;
use resi_api::services::semillas;
use resi_api::{EstadoApp, crear_router, database};
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() {
    // Sólo el .env de esta carpeta (no se busca hacia arriba: el de la raíz del repo apunta a producción).
    // Las variables que ya existen (Render, Docker) tienen prioridad sobre el archivo.
    let _ = dotenvy::from_path(Path::new(".env"));

    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| EnvFilter::new("info,sqlx=warn,tower_http=info")),
        )
        .init();

    if let Err(e) = arrancar().await {
        tracing::error!("{e}");
        std::process::exit(1);
    }
}

async fn arrancar() -> Result<(), String> {
    let config = Config::desde_entorno().map_err(|e| e.to_string())?;
    tracing::info!(
        host = %config.base.host,
        base = %config.base.base,
        "conectando a PostgreSQL"
    );

    let pool = database::conectar(&config.base).await.map_err(|e| {
        format!(
            "No se pudo conectar a la base de datos ({}): {e}. Revisá POSTGRES_* en el .env y, si usás Supabase, que el proyecto no esté pausado.",
            config.base.host
        )
    })?;
    database::migrar(&pool)
        .await
        .map_err(|e| format!("No se pudieron aplicar las migraciones: {e}"))?;
    tracing::info!("base de datos lista (migraciones al día)");
    // Datos iniciales (avatares, administrador y escuela demo) que falten, como el Seeder de C#.
    semillas::cargar(&pool, &config)
        .await
        .map_err(|e| format!("No se pudieron cargar los datos iniciales: {e}"))?;
    tokio::fs::create_dir_all(&config.uploads)
        .await
        .map_err(|e| {
            format!(
                "No se pudo crear la carpeta de fotos {:?}: {e}",
                config.uploads
            )
        })?;

    let direccion = SocketAddr::from(([0, 0, 0, 0], config.puerto));
    let estado = EstadoApp::new(pool, config);
    tracing::info!("Visión artificial: {}", estado.vision.descripcion());
    let app = crear_router(estado);

    let escucha = tokio::net::TcpListener::bind(direccion)
        .await
        .map_err(|e| format!("No se pudo abrir el puerto {}: {e}", direccion.port()))?;
    tracing::info!("API escuchando en http://{direccion}");

    // La IP de la conexión se usa en los límites de frecuencia cuando no hay proxy.
    axum::serve(
        escucha,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(async {
        let _ = tokio::signal::ctrl_c().await;
        tracing::info!("apagando la API");
    })
    .await
    .map_err(|e| e.to_string())
}
