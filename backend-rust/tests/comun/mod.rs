//! Utilidades compartidas por las pruebas de integración.

#![allow(dead_code)]

use std::path::Path;
use std::sync::atomic::{AtomicU32, Ordering};

use axum::Router;
use axum::body::Body;
use axum::http::{HeaderMap, Request, StatusCode};
use http_body_util::BodyExt;
use resi_api::config::Config;
use resi_api::{EstadoApp, database};
use serde_json::Value;
use sqlx::PgPool;
use tower::ServiceExt;

/// Configuración de pruebas: lee backend-rust/.env y se niega a seguir si la base no es local,
/// para que una prueba nunca pueda tocar la base de producción. Sin sitio web (aunque el `.env` diga
/// dónde está): las pruebas de la API esperan el ruteo sin el `MapFallback` del sitio; las del sitio
/// usan su propia carpeta.
pub fn config() -> Config {
    let _ = dotenvy::from_path(Path::new(env!("CARGO_MANIFEST_DIR")).join(".env"));
    let mut config = Config::desde_entorno().expect("falta configurar backend-rust/.env");
    config.sitio = std::path::PathBuf::from("sin-sitio-en-las-pruebas");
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

/// Respuesta completa de un pedido de prueba.
pub struct Respuesta {
    pub estado: StatusCode,
    pub cabeceras: HeaderMap,
    pub cuerpo: Vec<u8>,
}

impl Respuesta {
    pub fn json(&self) -> Value {
        serde_json::from_slice(&self.cuerpo)
            .unwrap_or_else(|_| panic!("no es JSON: {:?}", String::from_utf8_lossy(&self.cuerpo)))
    }

    pub fn cookies(&self) -> Vec<String> {
        self.cabeceras
            .get_all("set-cookie")
            .iter()
            .map(|v| v.to_str().unwrap().to_string())
            .collect()
    }
}

pub async fn pedir(app: &Router, pedido: Request<Body>) -> Respuesta {
    let r = app.clone().oneshot(pedido).await.unwrap();
    Respuesta {
        estado: r.status(),
        cabeceras: r.headers().clone(),
        cuerpo: r.into_body().collect().await.unwrap().to_bytes().to_vec(),
    }
}

fn con_cuerpo(
    metodo: &str,
    ruta: &str,
    cuerpo: Value,
    cabeceras: &[(&str, &str)],
) -> Request<Body> {
    let mut p = Request::builder()
        .method(metodo)
        .uri(ruta)
        .header("content-type", "application/json");
    for (n, v) in cabeceras {
        p = p.header(*n, *v);
    }
    p.body(Body::from(cuerpo.to_string())).unwrap()
}

pub fn post(ruta: &str, cuerpo: Value, cabeceras: &[(&str, &str)]) -> Request<Body> {
    con_cuerpo("POST", ruta, cuerpo, cabeceras)
}

pub fn put(ruta: &str, cuerpo: Value, cabeceras: &[(&str, &str)]) -> Request<Body> {
    con_cuerpo("PUT", ruta, cuerpo, cabeceras)
}

pub fn get_con(ruta: &str, cabeceras: &[(&str, &str)]) -> Request<Body> {
    let mut p = Request::get(ruta);
    for (n, v) in cabeceras {
        p = p.header(*n, *v);
    }
    p.body(Body::empty()).unwrap()
}

/// Texto único por prueba (sirve como usuario: sólo letras, números y guion bajo).
pub fn unico(prefijo: &str) -> String {
    static N: AtomicU32 = AtomicU32::new(0);
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .subsec_nanos();
    format!(
        "{prefijo}_{}_{}_{}",
        std::process::id(),
        nanos,
        N.fetch_add(1, Ordering::Relaxed)
    )
}
