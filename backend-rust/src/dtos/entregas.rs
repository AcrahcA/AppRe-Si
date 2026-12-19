//! Formatos JSON de `/api/entregas` (los mismos que `EntregaDto` y `CanjeRequest` en C#).

use std::collections::BTreeMap;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use validator::{Validate, ValidationErrors};

use crate::errors::ErrorApi;
use crate::models::{Entrega, EstadoEntrega, MetodoValidacion};
use crate::utils::fecha;
use crate::utils::json::{serializar_double_opcional, texto_o_vacio};
use crate::utils::validacion::requerido;

/// Una entrega (foto de un residuo) con su análisis y su canje.
#[derive(Debug, Clone, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EntregaDto {
    pub id: i32,
    #[serde(serialize_with = "fecha::serializar")]
    #[schema(value_type = String, format = DateTime)]
    pub fecha_hora: DateTime<Utc>,
    /// EnAnalisis, Pendiente, Canjeado o Rechazado.
    #[schema(example = "Pendiente")]
    pub estado: String,
    pub material_detectado: Option<String>,
    #[serde(rename = "confianzaIA", serialize_with = "serializar_double_opcional")]
    pub confianza_ia: Option<f64>,
    pub motivo_rechazo: Option<String>,
    /// Ruta pública de la foto (`/uploads/entregas/...`).
    pub foto_url: Option<String>,
    /// Ubicación del tacho donde se canjeó.
    pub tacho: Option<String>,
    /// NFC o QR.
    pub metodo_validacion: Option<String>,
    #[serde(serialize_with = "fecha::serializar_opcional")]
    #[schema(value_type = Option<String>, format = DateTime)]
    pub fecha_canje: Option<DateTime<Utc>>,
    #[serde(serialize_with = "fecha::serializar_opcional")]
    #[schema(value_type = Option<String>, format = DateTime)]
    pub expira_en: Option<DateTime<Utc>>,
    pub xp_otorgada: i32,
}

impl From<Entrega> for EntregaDto {
    fn from(e: Entrega) -> Self {
        Self {
            id: e.id,
            fecha_hora: e.fecha_hora,
            estado: e.estado,
            material_detectado: e.material_detectado,
            confianza_ia: e.confianza_ia,
            motivo_rechazo: e.motivo_rechazo,
            foto_url: e.foto_path,
            tacho: e.tacho_ubicacion,
            metodo_validacion: e.metodo_validacion,
            fecha_canje: e.fecha_canje,
            expira_en: e.expira_en,
            xp_otorgada: e.xp_otorgada,
        }
    }
}

/// `POST /api/entregas/{id}/canje`: el código leído del tacho.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudCanje {
    /// NFC o QR (también 0 o 1). Si falta, NFC.
    #[serde(default)]
    #[schema(value_type = String, example = "NFC")]
    pub metodo: MetodoValidacion,
    /// Lo que se leyó del sticker NFC o del QR del tacho.
    #[serde(default, deserialize_with = "texto_o_vacio")]
    pub codigo: String,
}

/// `[Required] Codigo`.
impl Validate for SolicitudCanje {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        requerido(&mut errores, "codigo", &self.codigo);
        if errores.is_empty() {
            Ok(())
        } else {
            Err(errores)
        }
    }
}

/// Respuesta del canje: la entrega canjeada y el progreso nuevo del alumno.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CanjeDto {
    pub entrega: EntregaDto,
    pub xp_banco: i32,
    pub racha_actual: i32,
    pub total_reciclajes: i32,
}

/// Lee el filtro `?estado=` del historial como el model binding de ASP.NET: el nombre del parámetro y
/// el valor sin importar mayúsculas, el número del estado (0 a 3) o varios separados por coma (se
/// combinan como banderas); vacío es sin filtro. Si hay varios `estado`, vale el primero.
pub fn estado_desde_query(pares: &[(String, String)]) -> Result<Option<EstadoEntrega>, ErrorApi> {
    let valores: Vec<&str> = pares
        .iter()
        .filter(|(clave, _)| clave.eq_ignore_ascii_case("estado"))
        .map(|(_, valor)| valor.as_str())
        .collect();
    let Some(primero) = valores.first() else {
        return Ok(None);
    };
    if primero.trim().is_empty() {
        return Ok(None);
    }
    // El mensaje muestra todos los valores recibidos, separados por coma.
    let intentado = valores.join(",");
    let error = |mensaje: String| {
        ErrorApi::Validacion(BTreeMap::from([("estado".to_string(), vec![mensaje])]))
    };
    let numero = valor_de_enum(primero)
        .ok_or_else(|| error(format!("The value '{intentado}' is not valid.")))?;
    usize::try_from(numero)
        .ok()
        .and_then(|i| EstadoEntrega::TODOS.get(i).copied())
        .map(Some)
        .ok_or_else(|| error(format!("The value '{intentado}' is invalid.")))
}

/// Como `Enum.Parse(tipo, valor, ignoreCase: true)` de .NET: un número, o nombres separados por coma.
fn valor_de_enum(valor: &str) -> Option<i64> {
    let valor = valor.trim();
    if valor.starts_with(|c: char| c.is_ascii_digit() || c == '-' || c == '+')
        && let Ok(n) = valor.parse::<i32>()
    {
        return Some(i64::from(n));
    }
    valor.split(',').try_fold(0i64, |acumulado, parte| {
        let parte = parte.trim();
        EstadoEntrega::TODOS
            .iter()
            .position(|e| e.como_texto().eq_ignore_ascii_case(parte))
            .map(|i| acumulado | i as i64)
    })
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn filtro(query: &[(&str, &str)]) -> Result<Option<EstadoEntrega>, String> {
        let pares: Vec<(String, String)> = query
            .iter()
            .map(|(c, v)| (c.to_string(), v.to_string()))
            .collect();
        estado_desde_query(&pares).map_err(|e| match e {
            ErrorApi::Validacion(campos) => campos["estado"][0].clone(),
            otro => panic!("error inesperado: {otro:?}"),
        })
    }

    #[test]
    fn el_filtro_de_estado_se_lee_como_en_aspnet() {
        assert_eq!(filtro(&[]), Ok(None));
        assert_eq!(filtro(&[("estado", "")]), Ok(None));
        assert_eq!(filtro(&[("estado", "  ")]), Ok(None));
        assert_eq!(filtro(&[("otro", "x")]), Ok(None));
        assert_eq!(
            filtro(&[("estado", "Pendiente")]),
            Ok(Some(EstadoEntrega::Pendiente))
        );
        assert_eq!(
            filtro(&[("Estado", "canjeado")]),
            Ok(Some(EstadoEntrega::Canjeado))
        );
        assert_eq!(
            filtro(&[("estado", " 3 ")]),
            Ok(Some(EstadoEntrega::Rechazado))
        );
        assert_eq!(
            filtro(&[("estado", "+0")]),
            Ok(Some(EstadoEntrega::EnAnalisis))
        );
        // Pendiente (1) | Canjeado (2) = Rechazado (3)
        assert_eq!(
            filtro(&[("estado", "Pendiente, Canjeado")]),
            Ok(Some(EstadoEntrega::Rechazado))
        );
        assert_eq!(
            filtro(&[("estado", "Pendiente"), ("estado", "Canjeado")]),
            Ok(Some(EstadoEntrega::Pendiente))
        );
    }

    #[test]
    fn el_filtro_de_estado_rechaza_valores_desconocidos() {
        assert_eq!(
            filtro(&[("estado", "todos")]),
            Err("The value 'todos' is not valid.".into())
        );
        assert_eq!(
            filtro(&[("estado", "Pendiente,")]),
            Err("The value 'Pendiente,' is not valid.".into())
        );
        assert_eq!(
            filtro(&[("estado", "99")]),
            Err("The value '99' is invalid.".into())
        );
        assert_eq!(
            filtro(&[("estado", "-1")]),
            Err("The value '-1' is invalid.".into())
        );
        assert_eq!(
            filtro(&[("estado", "x"), ("estado", "Pendiente")]),
            Err("The value 'x,Pendiente' is not valid.".into())
        );
    }

    #[test]
    fn la_solicitud_de_canje_exige_el_codigo() {
        let s: SolicitudCanje = serde_json::from_str(r#"{"codigo":"  "}"#).unwrap();
        assert_eq!(s.metodo, MetodoValidacion::Nfc);
        let errores = ErrorApi::from(s.validate().unwrap_err());
        let ErrorApi::Validacion(campos) = errores else {
            panic!()
        };
        assert_eq!(campos["Codigo"], vec!["The Codigo field is required."]);
        let s: SolicitudCanje = serde_json::from_str(r#"{"metodo":"qr","codigo":"X"}"#).unwrap();
        assert_eq!(s.metodo, MetodoValidacion::Qr);
        assert!(s.validate().is_ok());
    }
}
