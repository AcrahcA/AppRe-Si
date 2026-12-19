//! Lectura y validación del cuerpo JSON de los pedidos, con los mismos errores que ASP.NET.

use indexmap::IndexMap;

use axum::Json;
use axum::extract::rejection::JsonRejection;
use axum::extract::{FromRequest, Request};
use axum::http::StatusCode;
use axum::http::header::CONTENT_LENGTH;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::Value;
use validator::Validate;

use crate::errors::ErrorApi;
use crate::utils::json_web;

/// Tamaño máximo de un pedido, el mismo que trae Kestrel por defecto (`MaxRequestBodySize`).
pub const LIMITE_CUERPO: usize = 30_000_000;

/// Cuerpo JSON ya leído (con las reglas de System.Text.Json de ASP.NET: ver `json_web`) y validado.
/// Si el JSON está mal formado o falta el Content-Type, responde como ASP.NET (400 con `errors`, o
/// 415); si pasa de `LIMITE_CUERPO`, 413 sin cuerpo (Kestrel corta la lectura).
pub struct JsonSolicitud<T>(pub T);

impl<S, T> FromRequest<S> for JsonSolicitud<T>
where
    S: Send + Sync,
    T: DeserializeOwned + Validate,
{
    type Rejection = ErrorApi;

    async fn from_request(req: Request, estado: &S) -> Result<Self, ErrorApi> {
        let declarado = req
            .headers()
            .get(CONTENT_LENGTH)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.trim().parse::<u64>().ok());
        if declarado.is_some_and(|largo| largo > LIMITE_CUERPO as u64) {
            return Err(ErrorApi::CuerpoMuyGrande);
        }
        let json = match Json::<Value>::from_request(req, estado).await {
            Ok(Json(json)) => json,
            Err(JsonRejection::MissingJsonContentType(_)) => return Err(ErrorApi::TipoNoSoportado),
            Err(e) if e.status() == StatusCode::PAYLOAD_TOO_LARGE => {
                return Err(ErrorApi::CuerpoMuyGrande);
            }
            Err(_) => return Err(json_ilegible()),
        };
        let valor: T = json_web::leer(json).map_err(|_| json_ilegible())?;
        valor.validate()?;
        Ok(Self(valor))
    }
}

/// Cuerpo que no se puede leer como el JSON esperado (roto, vacío o con un tipo equivocado).
fn json_ilegible() -> ErrorApi {
    ErrorApi::Validacion(IndexMap::from([(
        "$".to_string(),
        vec!["El cuerpo del pedido no es un JSON válido.".to_string()],
    )]))
}

/// Un texto que falta o es `null` se lee como vacío: la validación lo marca como obligatorio,
/// igual que hace ASP.NET con `[Required]`.
pub fn texto_o_vacio<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    Ok(Option::<String>::deserialize(d)?.unwrap_or_default())
}

/// Un `double` como lo escribe System.Text.Json: el texto más corto que lo representa, sin ".0" en los
/// enteros, y con exponente `E+XX` / `E-XX` (dos dígitos o más) por debajo de 0.0001 o desde 1E+15.
pub fn texto_double(valor: f64) -> String {
    if valor == 0.0 {
        return if valor.is_sign_negative() { "-0" } else { "0" }.to_string();
    }
    let cientifico = format!("{:e}", valor.abs()); // "8.5e-1": dígitos más cortos que vuelven al mismo valor
    let (mantisa, exponente) = cientifico.split_once('e').unwrap_or((&cientifico, "0"));
    let exponente: i32 = exponente.parse().unwrap_or(0);
    let digitos = mantisa.replace('.', "");
    let signo = if valor < 0.0 { "-" } else { "" };

    if !(-4..15).contains(&exponente) {
        let (primero, resto) = digitos.split_at(1);
        let resto = if resto.is_empty() {
            String::new()
        } else {
            format!(".{resto}")
        };
        let signo_exp = if exponente < 0 { '-' } else { '+' };
        return format!("{signo}{primero}{resto}E{signo_exp}{:02}", exponente.abs());
    }
    if exponente < 0 {
        let ceros = "0".repeat((-exponente - 1) as usize);
        return format!("{signo}0.{ceros}{digitos}");
    }
    let enteros = exponente as usize + 1;
    if digitos.len() <= enteros {
        format!("{signo}{digitos}{}", "0".repeat(enteros - digitos.len()))
    } else {
        format!("{signo}{}.{}", &digitos[..enteros], &digitos[enteros..])
    }
}

/// Para `#[serde(serialize_with = "json::serializar_double_opcional")]`.
pub fn serializar_double_opcional<S: Serializer>(
    valor: &Option<f64>,
    s: S,
) -> Result<S::Ok, S::Error> {
    match valor {
        Some(v) if v.is_finite() => serde_json::value::RawValue::from_string(texto_double(*v))
            .map_err(serde::ser::Error::custom)?
            .serialize(s),
        _ => s.serialize_none(),
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn los_double_se_escriben_como_en_dotnet() {
        for (valor, texto) in [
            (0.9, "0.9"),
            (1.0, "1"),
            (0.0, "0"),
            (0.25, "0.25"),
            (0.0001, "0.0001"),
            (0.00001, "1E-05"),
            (0.000012345, "1.2345E-05"),
            (123.456, "123.456"),
            (100.0, "100"),
            (999_999_999_999_999.0, "999999999999999"),
            (1e15, "1E+15"),
            (1.5e300, "1.5E+300"),
            (-2.5, "-2.5"),
            (0.1 + 0.2, "0.30000000000000004"),
        ] {
            assert_eq!(texto_double(valor), texto, "{valor}");
        }
    }

    #[test]
    fn el_double_va_como_numero_en_el_json() {
        #[derive(serde::Serialize)]
        struct Dato {
            #[serde(serialize_with = "serializar_double_opcional")]
            a: Option<f64>,
            #[serde(serialize_with = "serializar_double_opcional")]
            b: Option<f64>,
            #[serde(serialize_with = "serializar_double_opcional")]
            c: Option<f64>,
        }
        let json = serde_json::to_string(&Dato {
            a: Some(1.0),
            b: Some(0.00001),
            c: None,
        })
        .unwrap();
        assert_eq!(json, r#"{"a":1,"b":1E-05,"c":null}"#);
    }
}
