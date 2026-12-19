//! Manejo centralizado de errores: cada error de la API se convierte en una respuesta HTTP
//! con el mismo formato que la versión en C#, que es el que leen la app y el panel:
//! - errores de negocio: `{ "mensaje": "..." }` con su código HTTP;
//! - errores de validación: el formato de ASP.NET (`title`, `status`, `errors`).

use std::cmp::Ordering;

use axum::Json;
use axum::http::header::{CONTENT_TYPE, WWW_AUTHENTICATE};
use axum::http::{HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use indexmap::IndexMap;
use serde_json::json;
use thiserror::Error;
use validator::ValidationErrors;

pub type Resultado<T> = Result<T, ErrorApi>;

#[derive(Debug, Error)]
pub enum ErrorApi {
    #[error("{0}")]
    Solicitud(String),
    #[error("{0}")]
    NoAutorizado(String),
    #[error("{0}")]
    Prohibido(String),
    #[error("{0}")]
    NoEncontrado(String),
    #[error("{0}")]
    Conflicto(String),
    #[error("{0}")]
    NoProcesable(String),
    #[error("Demasiados intentos seguidos. Esperá un momento y probá de nuevo.")]
    DemasiadosIntentos,
    /// Pedido a una ruta protegida sin sesión válida: 401 sin cuerpo, como `[Authorize]` en ASP.NET.
    #[error("No autenticado")]
    NoAutenticado,
    /// Como `NoAutenticado`, pero el pedido traía un token que no sirve: ASP.NET lo indica en
    /// `WWW-Authenticate` con `error="invalid_token"` y, a veces, el motivo.
    #[error("Token inválido")]
    TokenInvalido(Option<String>),
    /// Sesión válida pero con otro rol: 403 sin cuerpo.
    #[error("Sin permiso")]
    SinPermiso,
    #[error("Content-Type no soportado")]
    TipoNoSoportado,
    /// `NotFound()` de un controller de ASP.NET: 404 con "problem details" (no `{mensaje}`).
    #[error("No encontrado")]
    RecursoNoEncontrado,
    /// El cuerpo pasa el tamaño máximo de Kestrel: 413 sin cuerpo.
    #[error("Cuerpo demasiado grande")]
    CuerpoMuyGrande,
    /// La ruta no existe (por ejemplo, un id que no es un número): 404 sin cuerpo, como el ruteo de ASP.NET.
    #[error("Ruta inexistente")]
    RutaInexistente,
    /// Campo → mensajes, en el orden en que salen en `errors`.
    #[error("Datos inválidos")]
    Validacion(IndexMap<String, Vec<String>>),
    #[error("Error de base de datos: {0}")]
    BaseDeDatos(#[from] sqlx::Error),
    #[error("{0}")]
    Interno(String),
}

impl ErrorApi {
    pub fn estado(&self) -> StatusCode {
        match self {
            Self::Solicitud(_) | Self::Validacion(_) => StatusCode::BAD_REQUEST,
            Self::NoAutorizado(_) => StatusCode::UNAUTHORIZED,
            Self::Prohibido(_) => StatusCode::FORBIDDEN,
            Self::NoEncontrado(_) => StatusCode::NOT_FOUND,
            Self::Conflicto(_) => StatusCode::CONFLICT,
            Self::NoProcesable(_) => StatusCode::UNPROCESSABLE_ENTITY,
            Self::DemasiadosIntentos => StatusCode::TOO_MANY_REQUESTS,
            Self::NoAutenticado | Self::TokenInvalido(_) => StatusCode::UNAUTHORIZED,
            Self::SinPermiso => StatusCode::FORBIDDEN,
            Self::TipoNoSoportado => StatusCode::UNSUPPORTED_MEDIA_TYPE,
            Self::RecursoNoEncontrado | Self::RutaInexistente => StatusCode::NOT_FOUND,
            Self::CuerpoMuyGrande => StatusCode::PAYLOAD_TOO_LARGE,
            Self::BaseDeDatos(_) | Self::Interno(_) => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }
}

/// Los campos con errores, en PascalCase (el orden en que salen lo pone `orden_de_claves`).
impl From<ValidationErrors> for ErrorApi {
    fn from(errores: ValidationErrors) -> Self {
        let campos = errores
            .field_errors()
            .into_iter()
            .map(|(campo, lista)| {
                let mensajes = lista
                    .iter()
                    .map(|e| {
                        e.message
                            .as_ref()
                            .map(|m| m.to_string())
                            .unwrap_or_else(|| format!("El campo {} no es válido.", pascal(&campo)))
                    })
                    .collect();
                (pascal(&campo), mensajes)
            })
            .collect();
        Self::Validacion(campos)
    }
}

/// Orden de las claves de `errors`: el de `ModelStateDictionary` de ASP.NET, que guarda las claves
/// ordenadas primero por largo y después sin distinguir mayúsculas (`OrdinalIgnoreCase`). Así, en el
/// registro sale `Password`, `Username`, `NombreCompleto`, y en la auditoría `estado`, `pagina`,
/// `escuelaId`. Las claves son nombres de campos o parámetros, en ASCII.
pub(crate) fn orden_de_claves(a: &str, b: &str) -> Ordering {
    let largo = |t: &str| t.encode_utf16().count();
    largo(a).cmp(&largo(b)).then_with(|| {
        a.bytes()
            .map(|c| c.to_ascii_uppercase())
            .cmp(b.bytes().map(|c| c.to_ascii_uppercase()))
    })
}

/// Marca de una respuesta cuyo `Content-Type` es exactamente `application/json`, sin el charset que
/// `middleware::cabeceras` agrega a los demás JSON: ASP.NET escribe a mano el 403 anti-CSRF y el 429
/// del limitador, sin charset.
#[derive(Clone, Copy)]
pub struct JsonSinCharset;

/// ASP.NET nombra los campos de los errores de validación en PascalCase ("NombreCompleto").
pub(crate) fn pascal(campo: &str) -> String {
    campo
        .split('_')
        .map(|parte| {
            let mut letras = parte.chars();
            letras
                .next()
                .map(|p| p.to_uppercase().chain(letras).collect::<String>())
                .unwrap_or_default()
        })
        .collect()
}

impl IntoResponse for ErrorApi {
    fn into_response(self) -> Response {
        let estado = self.estado();
        match &self {
            Self::NoAutenticado => {
                return (estado, [(WWW_AUTHENTICATE, "Bearer")]).into_response();
            }
            Self::TokenInvalido(motivo) => {
                const BASE: &str = r#"Bearer error="invalid_token""#;
                let valor = motivo
                    .as_ref()
                    .and_then(|m| {
                        HeaderValue::from_str(&format!(r#"{BASE}, error_description="{m}""#)).ok()
                    })
                    .unwrap_or(HeaderValue::from_static(BASE));
                return (estado, [(WWW_AUTHENTICATE, valor)]).into_response();
            }
            Self::SinPermiso | Self::RutaInexistente | Self::CuerpoMuyGrande => {
                return estado.into_response();
            }
            Self::RecursoNoEncontrado => {
                let cuerpo = json!({
                    "type": "https://tools.ietf.org/html/rfc9110#section-15.5.5",
                    "title": "Not Found",
                    "status": 404,
                });
                return problema(estado, cuerpo);
            }
            Self::TipoNoSoportado => {
                let cuerpo = json!({
                    "type": "https://tools.ietf.org/html/rfc9110#section-15.5.16",
                    "title": "Unsupported Media Type",
                    "status": 415,
                });
                return problema(estado, cuerpo);
            }
            Self::Validacion(campos) => {
                let mut ordenados: Vec<_> = campos.iter().collect();
                ordenados.sort_by(|a, b| orden_de_claves(a.0, b.0));
                let campos: serde_json::Map<String, serde_json::Value> = ordenados
                    .into_iter()
                    .map(|(campo, mensajes)| (campo.clone(), json!(mensajes)))
                    .collect();
                let cuerpo = json!({
                    "type": "https://tools.ietf.org/html/rfc9110#section-15.5.1",
                    "title": "One or more validation errors occurred.",
                    "status": 400,
                    "errors": campos,
                });
                return problema(estado, cuerpo);
            }
            _ => {}
        }
        let cuerpo = match &self {
            Self::BaseDeDatos(e) => {
                // El detalle técnico va sólo al registro del servidor, nunca al cliente.
                tracing::error!(error = %e, "error de base de datos");
                json!({ "mensaje": "El servidor tuvo un problema. Probá de nuevo en un rato." })
            }
            Self::Interno(detalle) => {
                tracing::error!(%detalle, "error interno");
                json!({ "mensaje": "El servidor tuvo un problema. Probá de nuevo en un rato." })
            }
            otro => json!({ "mensaje": otro.to_string() }),
        };
        let mut respuesta = (estado, Json(cuerpo)).into_response();
        if matches!(self, Self::Prohibido(_) | Self::DemasiadosIntentos) {
            respuesta.extensions_mut().insert(JsonSinCharset);
        }
        respuesta
    }
}

/// Respuesta "problem details" (RFC 9457) con el mismo Content-Type que ASP.NET.
fn problema(estado: StatusCode, cuerpo: serde_json::Value) -> Response {
    let mut respuesta = (estado, Json(cuerpo)).into_response();
    respuesta.headers_mut().insert(
        CONTENT_TYPE,
        HeaderValue::from_static("application/problem+json; charset=utf-8"),
    );
    respuesta
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use http_body_util::BodyExt;
    use serde::Deserialize;
    use validator::Validate;

    async fn cuerpo(e: ErrorApi) -> (StatusCode, serde_json::Value) {
        let r = e.into_response();
        let estado = r.status();
        let bytes = r.into_body().collect().await.unwrap().to_bytes();
        (estado, serde_json::from_slice(&bytes).unwrap())
    }

    #[tokio::test]
    async fn errores_de_negocio_usan_mensaje_y_su_codigo() {
        let (estado, json) = cuerpo(ErrorApi::Conflicto("Ese nombre ya está en uso".into())).await;
        assert_eq!(estado, StatusCode::CONFLICT);
        assert_eq!(json, json!({ "mensaje": "Ese nombre ya está en uso" }));

        let (estado, _) = cuerpo(ErrorApi::NoProcesable("Fuera de horario".into())).await;
        assert_eq!(estado, StatusCode::UNPROCESSABLE_ENTITY);

        let (estado, json) = cuerpo(ErrorApi::DemasiadosIntentos).await;
        assert_eq!(estado, StatusCode::TOO_MANY_REQUESTS);
        assert_eq!(
            json["mensaje"],
            "Demasiados intentos seguidos. Esperá un momento y probá de nuevo."
        );
    }

    #[tokio::test]
    async fn errores_internos_no_muestran_detalles() {
        let (estado, json) = cuerpo(ErrorApi::Interno("clave filtrada".into())).await;
        assert_eq!(estado, StatusCode::INTERNAL_SERVER_ERROR);
        assert!(!json.to_string().contains("clave filtrada"));
    }

    #[tokio::test]
    async fn los_campos_salen_en_el_orden_de_aspnet() {
        use crate::utils::validacion::{agregar, requerido};
        let mut e = ValidationErrors::new();
        requerido(&mut e, "nombre_completo", "");
        requerido(&mut e, "username", "");
        agregar(&mut e, "username", "otro mensaje");
        requerido(&mut e, "password", "");
        let (_, json) = cuerpo(e.into()).await;
        let claves: Vec<&String> = json["errors"].as_object().unwrap().keys().collect();
        assert_eq!(claves, ["Password", "Username", "NombreCompleto"]);
        assert_eq!(
            json["errors"]["Username"],
            json!(["The Username field is required.", "otro mensaje"])
        );

        // Primero por largo y después sin distinguir mayúsculas, en el orden en que lleguen.
        let mut campos = IndexMap::new();
        for clave in [
            "escuelaId",
            "pagina",
            "estado",
            "NombresEtapas",
            "Clave",
            "clase",
        ] {
            campos.insert(clave.to_string(), vec!["x".to_string()]);
        }
        let (_, json) = cuerpo(ErrorApi::Validacion(campos)).await;
        let claves: Vec<&String> = json["errors"].as_object().unwrap().keys().collect();
        assert_eq!(
            claves,
            [
                "clase",
                "Clave",
                "estado",
                "pagina",
                "escuelaId",
                "NombresEtapas"
            ]
        );
    }

    #[test]
    fn el_403_anti_csrf_y_el_429_van_sin_charset() {
        for e in [
            ErrorApi::Prohibido("x".into()),
            ErrorApi::DemasiadosIntentos,
        ] {
            assert!(
                e.into_response()
                    .extensions()
                    .get::<JsonSinCharset>()
                    .is_some()
            );
        }
        let r = ErrorApi::Conflicto("x".into()).into_response();
        assert!(r.extensions().get::<JsonSinCharset>().is_none());
    }

    #[derive(Deserialize, Validate)]
    struct Ejemplo {
        #[validate(length(min = 1, message = "El usuario es obligatorio."))]
        nombre_completo: String,
    }

    #[tokio::test]
    async fn validacion_tiene_el_formato_de_aspnet() {
        let e = Ejemplo {
            nombre_completo: String::new(),
        };
        let r = ErrorApi::from(e.validate().unwrap_err()).into_response();
        assert_eq!(
            r.headers()[CONTENT_TYPE],
            "application/problem+json; charset=utf-8"
        );
        let (estado, json) = cuerpo(e.validate().unwrap_err().into()).await;
        assert_eq!(estado, StatusCode::BAD_REQUEST);
        assert_eq!(json["status"], 400);
        assert_eq!(json["title"], "One or more validation errors occurred.");
        assert_eq!(
            json["errors"]["NombreCompleto"],
            json!(["El usuario es obligatorio."])
        );
    }
}
