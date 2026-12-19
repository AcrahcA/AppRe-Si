//! Configuración leída de variables de entorno, con los mismos nombres y valores por defecto
//! que la API de C# (`AppConfig.cs`), así el mismo `.env` o las variables de Render sirven para las dos.

use std::fmt;
use std::path::PathBuf;

use chrono_tz::Tz;
use sqlx::postgres::PgSslMode;
use thiserror::Error;

#[derive(Debug, Error, PartialEq)]
pub enum ErrorConfig {
    #[error("Falta la variable de entorno {0} (ver .env.example)")]
    Falta(&'static str),
    #[error("JWT_SECRET debe tener al menos 32 caracteres")]
    SecretoCorto,
    #[error("POSTGRES_SSL_MODE inválido: {0} (usá Disable, Prefer, Require o VerifyFull)")]
    SslInvalido(String),
    #[error("{0} debe ser un número entero")]
    NoEsNumero(&'static str),
}

/// Datos de conexión a PostgreSQL (local, Docker o Supabase).
#[derive(Clone)]
pub struct ConfigBase {
    pub host: String,
    pub puerto: u16,
    pub base: String,
    pub usuario: String,
    pub clave: String,
    pub ssl: PgSslMode,
    pub max_conexiones: u32,
}

impl fmt::Debug for ConfigBase {
    // La contraseña nunca aparece en los registros.
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ConfigBase")
            .field("host", &self.host)
            .field("puerto", &self.puerto)
            .field("base", &self.base)
            .field("usuario", &self.usuario)
            .field("clave", &"***")
            .field("ssl", &self.ssl)
            .field("max_conexiones", &self.max_conexiones)
            .finish()
    }
}

#[derive(Clone)]
pub struct Config {
    pub puerto: u16,
    pub base: ConfigBase,
    pub jwt_secreto: String,
    pub jwt_emisor: String,
    pub jwt_audiencia: String,
    pub jwt_horas: i64,
    pub cors_origenes: Vec<String>,
    pub zona: Tz,
    pub vision_url: Option<String>,
    pub vision_clave: Option<String>,
    pub canje_expiracion_minutos: i64,
    pub xp_por_canje: i32,
    pub meta_diaria_residuos: i32,
    pub expo_token: Option<String>,
    pub admin_usuario: String,
    pub admin_clave: Option<String>,
    pub datos_demo: bool,
    pub uploads: PathBuf,
    /// Carpeta del sitio web compilado (inicio, panel y PWA). En C# es la `wwwroot` de la API.
    pub sitio: PathBuf,
    pub swagger: bool,
}

impl fmt::Debug for Config {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Config")
            .field("puerto", &self.puerto)
            .field("base", &self.base)
            .field("jwt_emisor", &self.jwt_emisor)
            .field("jwt_audiencia", &self.jwt_audiencia)
            .field("cors_origenes", &self.cors_origenes)
            .field("zona", &self.zona)
            .field("vision", &self.vision_url.as_ref().map(|_| "configurada"))
            .field("uploads", &self.uploads)
            .field("sitio", &self.sitio)
            .finish_non_exhaustive()
    }
}

impl Config {
    /// Lee la configuración de las variables de entorno del proceso.
    pub fn desde_entorno() -> Result<Self, ErrorConfig> {
        Self::desde(|k| std::env::var(k).ok())
    }

    /// Lee la configuración de cualquier fuente (en las pruebas, un mapa en memoria).
    pub fn desde(leer: impl Fn(&str) -> Option<String>) -> Result<Self, ErrorConfig> {
        let valor = |k: &str| leer(k).filter(|v| !v.trim().is_empty());
        let texto = |k: &str, def: &str| valor(k).unwrap_or_else(|| def.to_string());
        let requerido = |k: &'static str| valor(k).ok_or(ErrorConfig::Falta(k));
        // Igual que EnvInt en C#: si el número no se puede leer, se usa el valor por defecto.
        let entero =
            |k: &str, def: i64| valor(k).and_then(|v| v.trim().parse().ok()).unwrap_or(def);

        let jwt_secreto = requerido("JWT_SECRET")?;
        if jwt_secreto.chars().count() < 32 {
            return Err(ErrorConfig::SecretoCorto);
        }

        let puerto = valor("PORT")
            .or_else(|| valor("API_PORT"))
            .unwrap_or_else(|| "5080".into());
        let puerto = puerto
            .trim()
            .parse()
            .map_err(|_| ErrorConfig::NoEsNumero("PORT"))?;

        let base = ConfigBase {
            host: texto("POSTGRES_HOST", "localhost"),
            puerto: texto("POSTGRES_PORT", "5432")
                .trim()
                .parse()
                .map_err(|_| ErrorConfig::NoEsNumero("POSTGRES_PORT"))?,
            base: requerido("POSTGRES_DB")?,
            usuario: requerido("POSTGRES_USER")?,
            clave: requerido("POSTGRES_PASSWORD")?,
            ssl: modo_ssl(&texto("POSTGRES_SSL_MODE", "Prefer"))?,
            max_conexiones: entero("POSTGRES_MAX_POOL", 20).clamp(1, 1000) as u32,
        };

        // Si la zona no existe, se usa UTC (igual que en C#).
        let zona = texto("SCHOOL_TIMEZONE", "America/Argentina/Buenos_Aires")
            .parse()
            .unwrap_or(Tz::UTC);

        Ok(Self {
            puerto,
            base,
            jwt_secreto,
            jwt_emisor: texto("JWT_ISSUER", "resi-api"),
            jwt_audiencia: texto("JWT_AUDIENCE", "resi-clients"),
            jwt_horas: entero("JWT_EXPIRES_HOURS", 72),
            cors_origenes: texto("CORS_ORIGINS", "http://localhost:5173")
                .split(',')
                .map(str::trim)
                .filter(|o| !o.is_empty())
                .map(String::from)
                .collect(),
            zona,
            vision_url: valor("VISION_API_URL"),
            vision_clave: valor("VISION_API_KEY"),
            canje_expiracion_minutos: entero("CANJE_EXPIRACION_MINUTOS", 30),
            xp_por_canje: entero("XP_POR_CANJE", 50) as i32,
            meta_diaria_residuos: entero("META_DIARIA_RESIDUOS", 3) as i32,
            expo_token: valor("EXPO_ACCESS_TOKEN"),
            admin_usuario: texto("ADMIN_USERNAME", "admin"),
            // Como `string.IsNullOrEmpty` de C#: sólo cuenta como vacía si no tiene ningún carácter.
            admin_clave: leer("ADMIN_PASSWORD").filter(|v| !v.is_empty()),
            datos_demo: texto("SEED_DEMO_DATA", "false").eq_ignore_ascii_case("true"),
            uploads: PathBuf::from(texto("UPLOADS_PATH", "uploads")),
            sitio: PathBuf::from(texto("WWWROOT_PATH", "wwwroot")),
            swagger: texto("ENABLE_SWAGGER", "false").eq_ignore_ascii_case("true"),
        })
    }
}

/// Mismos valores que acepta Npgsql en POSTGRES_SSL_MODE (sin distinguir mayúsculas).
fn modo_ssl(valor: &str) -> Result<PgSslMode, ErrorConfig> {
    match valor.trim().to_ascii_lowercase().as_str() {
        "disable" => Ok(PgSslMode::Disable),
        "allow" => Ok(PgSslMode::Allow),
        "prefer" => Ok(PgSslMode::Prefer),
        "require" => Ok(PgSslMode::Require),
        "verifyca" | "verify-ca" => Ok(PgSslMode::VerifyCa),
        "verifyfull" | "verify-full" => Ok(PgSslMode::VerifyFull),
        _ => Err(ErrorConfig::SslInvalido(valor.to_string())),
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use std::collections::HashMap;

    fn con(pares: &[(&str, &str)]) -> Result<Config, ErrorConfig> {
        let mapa: HashMap<String, String> = pares
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect();
        Config::desde(|k| mapa.get(k).cloned())
    }

    const MINIMO: &[(&str, &str)] = &[
        ("JWT_SECRET", "0123456789abcdef0123456789abcdef"),
        ("POSTGRES_DB", "resi"),
        ("POSTGRES_USER", "resi_user"),
        ("POSTGRES_PASSWORD", "clave-de-prueba-xyz"),
    ];

    #[test]
    fn contrasena_del_admin_y_carpeta_del_sitio() {
        let mut pares = MINIMO.to_vec();
        pares.push(("ADMIN_PASSWORD", "   "));
        pares.push(("WWWROOT_PATH", "../backend/ReSi.Api/wwwroot"));
        let c = con(&pares).unwrap();
        // como string.IsNullOrEmpty de C#: espacios cuentan como contraseña
        assert_eq!(c.admin_clave.as_deref(), Some("   "));
        assert_eq!(c.sitio, PathBuf::from("../backend/ReSi.Api/wwwroot"));
        let mut pares = MINIMO.to_vec();
        pares.push(("ADMIN_PASSWORD", ""));
        assert_eq!(con(&pares).unwrap().admin_clave, None);
    }

    #[test]
    fn usa_los_mismos_valores_por_defecto_que_csharp() {
        let c = con(MINIMO).unwrap();
        assert_eq!(c.puerto, 5080);
        assert_eq!(c.base.host, "localhost");
        assert_eq!(c.base.puerto, 5432);
        assert_eq!(c.base.max_conexiones, 20);
        assert!(matches!(c.base.ssl, PgSslMode::Prefer));
        assert_eq!(c.jwt_emisor, "resi-api");
        assert_eq!(c.jwt_audiencia, "resi-clients");
        assert_eq!(c.jwt_horas, 72);
        assert_eq!(c.cors_origenes, vec!["http://localhost:5173"]);
        assert_eq!(c.zona, chrono_tz::America::Argentina::Buenos_Aires);
        assert_eq!(c.canje_expiracion_minutos, 30);
        assert_eq!(c.xp_por_canje, 50);
        assert_eq!(c.meta_diaria_residuos, 3);
        assert_eq!(c.admin_usuario, "admin");
        assert_eq!(c.admin_clave, None);
        assert_eq!(c.sitio, PathBuf::from("wwwroot"));
        assert!(!c.datos_demo);
        assert!(c.vision_url.is_none());
    }

    #[test]
    fn exige_un_secreto_jwt_largo() {
        let mut pares = MINIMO.to_vec();
        pares[0] = ("JWT_SECRET", "corto");
        assert_eq!(con(&pares).unwrap_err(), ErrorConfig::SecretoCorto);
    }

    #[test]
    fn avisa_que_variable_falta() {
        assert_eq!(
            con(&MINIMO[..1]).unwrap_err(),
            ErrorConfig::Falta("POSTGRES_DB")
        );
    }

    #[test]
    fn port_de_render_tiene_prioridad_sobre_api_port() {
        let mut pares = MINIMO.to_vec();
        pares.push(("API_PORT", "5090"));
        assert_eq!(con(&pares).unwrap().puerto, 5090);
        pares.push(("PORT", "10000"));
        assert_eq!(con(&pares).unwrap().puerto, 10000);
    }

    #[test]
    fn lee_ssl_cors_y_zona() {
        let mut pares = MINIMO.to_vec();
        pares.extend([
            ("POSTGRES_SSL_MODE", "Require"),
            ("CORS_ORIGINS", " http://a.com , http://b.com ,"),
            ("SCHOOL_TIMEZONE", "Zona/Inexistente"),
            ("XP_POR_CANJE", "no-numero"),
        ]);
        let c = con(&pares).unwrap();
        assert!(matches!(c.base.ssl, PgSslMode::Require));
        assert_eq!(c.cors_origenes, vec!["http://a.com", "http://b.com"]);
        assert_eq!(c.zona, Tz::UTC);
        assert_eq!(c.xp_por_canje, 50);

        let mut solo_ssl_malo = MINIMO.to_vec();
        solo_ssl_malo.push(("POSTGRES_SSL_MODE", "cualquiera"));
        assert!(matches!(
            con(&solo_ssl_malo).unwrap_err(),
            ErrorConfig::SslInvalido(_)
        ));
    }

    #[test]
    fn los_registros_no_muestran_secretos() {
        let c = con(MINIMO).unwrap();
        let texto = format!("{c:?}");
        assert!(!texto.contains("0123456789abcdef"));
        assert!(!texto.contains("clave-de-prueba-xyz"));
        assert!(texto.contains("***"));
    }
}
