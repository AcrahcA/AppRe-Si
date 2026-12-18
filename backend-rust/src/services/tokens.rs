//! Tokens JWT compatibles con los de la API de C# (`TokenService.cs`): mismo algoritmo (HS256), emisor,
//! audiencia y nombres de claims. Un token emitido por cualquiera de las dos APIs lo acepta la otra.

use chrono::Utc;
use jsonwebtoken::{Algorithm, DecodingKey, EncodingKey, Header, Validation, decode, encode};
use serde::{Deserialize, Serialize};

use crate::config::Config;
use crate::errors::ErrorApi;
use crate::models::Rol;

/// Margen de reloj que acepta C# (`ClockSkew`).
const MARGEN_SEGUNDOS: u64 = 60;

/// Los nombres de los claims son los que .NET le pone al token (`ClaimTypes.*`).
#[derive(Debug, Serialize, Deserialize)]
struct Payload {
    sub: String,
    #[serde(rename = "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier")]
    id: String,
    #[serde(rename = "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name")]
    nombre: String,
    #[serde(rename = "http://schemas.microsoft.com/ws/2008/06/identity/claims/role")]
    rol: String,
    exp: u64,
    iss: String,
    aud: String,
}

/// La sesión que representa un token válido.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sesion {
    pub id: i32,
    pub username: String,
    pub rol: Rol,
}

/// Crea un token. `horas` reemplaza la duración por defecto (el panel usa 8 horas).
pub fn crear(
    config: &Config,
    id: i32,
    username: &str,
    rol: Rol,
    horas: Option<i64>,
) -> Result<String, ErrorApi> {
    let segundos = horas.unwrap_or(config.jwt_horas).saturating_mul(3600);
    let exp = Utc::now().timestamp().saturating_add(segundos).max(0) as u64;
    let payload = Payload {
        sub: id.to_string(),
        id: id.to_string(),
        nombre: username.to_string(),
        rol: rol.como_texto().to_string(),
        exp,
        iss: config.jwt_emisor.clone(),
        aud: config.jwt_audiencia.clone(),
    };
    let firmar = || {
        let clave = EncodingKey::from_secret(config.jwt_secreto.as_bytes())?;
        encode(&Header::new(Algorithm::HS256), &payload, &clave)
    };
    firmar().map_err(|e| ErrorApi::Interno(format!("no se pudo firmar el token: {e}")))
}

/// Valida firma, emisor, audiencia y vencimiento. Cualquier problema devuelve `None`.
pub fn validar(config: &Config, token: &str) -> Option<Sesion> {
    verificar(config, token).ok()
}

/// Como `validar`, pero si el token no sirve dice por qué, con el texto que ASP.NET pone en
/// `error_description` de la cabecera `WWW-Authenticate` (`None` si ASP.NET no da detalle, como con un
/// token mal formado).
pub fn verificar(config: &Config, token: &str) -> Result<Sesion, Option<String>> {
    let mut reglas = Validation::new(Algorithm::HS256);
    reglas.set_issuer(&[config.jwt_emisor.as_str()]);
    reglas.set_audience(&[config.jwt_audiencia.as_str()]);
    reglas.set_required_spec_claims(&["exp", "iss", "aud"]);
    reglas.leeway = MARGEN_SEGUNDOS;

    let clave = DecodingKey::from_secret(config.jwt_secreto.as_bytes()).map_err(|_| None)?;
    let datos = decode::<Payload>(token, &clave, &reglas)
        .map_err(|e| motivo_de_rechazo(e.kind(), token, &clave))?;
    let sesion = || {
        Some(Sesion {
            id: datos.claims.id.parse().ok()?,
            username: datos.claims.nombre.clone(),
            rol: Rol::desde_texto(&datos.claims.rol)?,
        })
    };
    sesion().ok_or(None)
}

/// Claims que hacen falta para describir un rechazo.
#[derive(Deserialize)]
struct ClaimsDeRechazo {
    exp: Option<i64>,
    iss: Option<String>,
}

/// Mismos textos que `JwtBearerHandler` de ASP.NET (con Microsoft.IdentityModel 8).
fn motivo_de_rechazo(
    tipo: &jsonwebtoken::errors::ErrorKind,
    token: &str,
    clave: &DecodingKey,
) -> Option<String> {
    use jsonwebtoken::errors::ErrorKind;
    // La firma ya se verificó (el vencimiento y el emisor se revisan después): se releen los claims
    // sin esas reglas para armar el mensaje.
    let claims = || {
        let mut sin_reglas = Validation::new(Algorithm::HS256);
        sin_reglas.validate_exp = false;
        sin_reglas.validate_aud = false;
        sin_reglas.required_spec_claims.clear();
        decode::<ClaimsDeRechazo>(token, clave, &sin_reglas)
            .ok()
            .map(|d| d.claims)
    };
    match tipo {
        ErrorKind::InvalidSignature => Some("The signature key was not found".into()),
        ErrorKind::InvalidAudience => Some("The audience '(null)' is invalid".into()),
        ErrorKind::InvalidIssuer => {
            let emisor = claims().and_then(|c| c.iss);
            Some(format!(
                "The issuer '{}' is invalid",
                emisor.as_deref().unwrap_or("(null)")
            ))
        }
        ErrorKind::ExpiredSignature => {
            let vence = claims()
                .and_then(|c| c.exp)
                .and_then(|exp| chrono::DateTime::from_timestamp(exp, 0))?;
            // DateTime.ToString(CultureInfo.InvariantCulture) de .NET
            Some(format!(
                "The token expired at '{}'",
                vence.format("%m/%d/%Y %H:%M:%S")
            ))
        }
        _ => None,
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    const CLAIM_ID: &str = "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier";
    const CLAIM_NOMBRE: &str = "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name";
    const CLAIM_ROL: &str = "http://schemas.microsoft.com/ws/2008/06/identity/claims/role";

    fn config() -> Config {
        Config::desde(|k| {
            match k {
                "JWT_SECRET" => Some("un-secreto-de-prueba-con-mas-de-32-letras"),
                "POSTGRES_DB" => Some("x"),
                "POSTGRES_USER" => Some("x"),
                "POSTGRES_PASSWORD" => Some("x"),
                _ => None,
            }
            .map(String::from)
        })
        .unwrap()
    }

    #[test]
    fn ida_y_vuelta() {
        let c = config();
        let token = crear(&c, 7, "ana", Rol::Estudiante, None).unwrap();
        let sesion = validar(&c, &token).unwrap();
        assert_eq!(
            sesion,
            Sesion {
                id: 7,
                username: "ana".into(),
                rol: Rol::Estudiante
            }
        );
    }

    #[test]
    fn el_token_usa_los_nombres_de_claims_de_dotnet() {
        use base64::Engine;
        let token = crear(&config(), 3, "root", Rol::Admin, Some(8)).unwrap();
        let cuerpo = token.split('.').nth(1).unwrap();
        let bytes = base64::engine::general_purpose::URL_SAFE_NO_PAD
            .decode(cuerpo)
            .unwrap();
        let json: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(json["sub"], "3");
        assert_eq!(json[CLAIM_ID], "3");
        assert_eq!(json[CLAIM_NOMBRE], "root");
        assert_eq!(json[CLAIM_ROL], "Admin");
        assert_eq!(json["iss"], "resi-api");
        assert_eq!(json["aud"], "resi-clients");
    }

    #[test]
    fn rechaza_firma_emisor_y_vencimiento_incorrectos() {
        let c = config();
        let token = crear(&c, 1, "ana", Rol::Estudiante, None).unwrap();

        let mut otro_secreto = config();
        otro_secreto.jwt_secreto = "otro-secreto-distinto-de-mas-de-32-letras".into();
        assert!(validar(&otro_secreto, &token).is_none());

        let mut otro_emisor = config();
        otro_emisor.jwt_emisor = "otro".into();
        assert!(validar(&otro_emisor, &token).is_none());

        let mut otra_audiencia = config();
        otra_audiencia.jwt_audiencia = "otra".into();
        assert!(validar(&otra_audiencia, &token).is_none());

        // venció hace 2 minutos: fuera del margen de 1 minuto
        let vencido = crear(&c, 1, "ana", Rol::Estudiante, Some(0)).unwrap();
        assert!(
            validar(&c, &vencido).is_some(),
            "dentro del margen de reloj"
        );
        let muy_vencido = {
            let mut c2 = config();
            c2.jwt_horas = 0;
            let p = Payload {
                sub: "1".into(),
                id: "1".into(),
                nombre: "ana".into(),
                rol: "Estudiante".into(),
                exp: (Utc::now().timestamp() - 120) as u64,
                iss: c2.jwt_emisor.clone(),
                aud: c2.jwt_audiencia.clone(),
            };
            encode(
                &Header::new(Algorithm::HS256),
                &p,
                &EncodingKey::from_secret(c2.jwt_secreto.as_bytes()).unwrap(),
            )
            .unwrap()
        };
        assert!(validar(&c, &muy_vencido).is_none());
    }

    #[test]
    fn rechaza_basura() {
        let c = config();
        assert!(validar(&c, "").is_none());
        assert!(validar(&c, "esto.no.es-un-token").is_none());
    }

    /// Textos verificados contra la API de C# (cabecera WWW-Authenticate).
    #[test]
    fn el_motivo_del_rechazo_usa_los_textos_de_aspnet() {
        let c = config();
        let token = crear(&c, 1, "ana", Rol::Estudiante, None).unwrap();
        let motivo = |config: &Config, token: &str| verificar(config, token).unwrap_err();

        let mut otro_secreto = config();
        otro_secreto.jwt_secreto = "otro-secreto-distinto-de-mas-de-32-letras".into();
        assert_eq!(
            motivo(&otro_secreto, &token).as_deref(),
            Some("The signature key was not found")
        );
        let mut otro_emisor = config();
        otro_emisor.jwt_emisor = "otro".into();
        assert_eq!(
            motivo(&otro_emisor, &token).as_deref(),
            Some("The issuer 'resi-api' is invalid")
        );
        let mut otra_audiencia = config();
        otra_audiencia.jwt_audiencia = "otra".into();
        assert_eq!(
            motivo(&otra_audiencia, &token).as_deref(),
            Some("The audience '(null)' is invalid")
        );

        let exp = 1_797_620_038; // 2026-12-18 18:53:58 UTC
        let vencido = encode(
            &Header::new(Algorithm::HS256),
            &Payload {
                sub: "1".into(),
                id: "1".into(),
                nombre: "ana".into(),
                rol: "Estudiante".into(),
                exp,
                iss: c.jwt_emisor.clone(),
                aud: c.jwt_audiencia.clone(),
            },
            &EncodingKey::from_secret(c.jwt_secreto.as_bytes()).unwrap(),
        )
        .unwrap();
        assert_eq!(
            motivo(&c, &vencido).as_deref(),
            Some("The token expired at '12/18/2026 18:53:58'")
        );
        assert_eq!(motivo(&c, "x.y.z"), None);
    }
}
