//! Entidades de entregas: cada intento de reciclaje de un alumno (foto, análisis de la IA y canje en el
//! tacho) y los tachos donde se canjea (`Entrega.cs`, `Tacho` en `Escuela.cs`).

use std::fmt;

use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde::de::{self, Deserializer, Visitor};
use sqlx::FromRow;

/// Estado de una entrega. En la base se guarda con estos mismos nombres.
/// En análisis → Pendiente (la IA aprobó) → Canjeado (se validó en el tacho) / Rechazado.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EstadoEntrega {
    EnAnalisis,
    Pendiente,
    Canjeado,
    Rechazado,
}

impl EstadoEntrega {
    /// En el orden de la enumeración de C# (su número es la posición).
    pub const TODOS: [Self; 4] = [
        Self::EnAnalisis,
        Self::Pendiente,
        Self::Canjeado,
        Self::Rechazado,
    ];

    pub fn como_texto(self) -> &'static str {
        match self {
            Self::EnAnalisis => "EnAnalisis",
            Self::Pendiente => "Pendiente",
            Self::Canjeado => "Canjeado",
            Self::Rechazado => "Rechazado",
        }
    }
}

/// Cómo se validó el canje en el tacho. En la base y en el JSON: "NFC" o "QR". Si el pedido no lo
/// indica vale NFC, igual que el valor por defecto de la enumeración en C#.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum MetodoValidacion {
    #[default]
    Nfc,
    Qr,
}

impl MetodoValidacion {
    pub fn como_texto(self) -> &'static str {
        match self {
            Self::Nfc => "NFC",
            Self::Qr => "QR",
        }
    }
}

/// Como el conversor de enums de .NET: el nombre sin importar mayúsculas, o el número (0 / 1).
impl<'de> Deserialize<'de> for MetodoValidacion {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct V;
        impl Visitor<'_> for V {
            type Value = MetodoValidacion;

            fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                f.write_str("\"NFC\" o \"QR\"")
            }

            fn visit_str<E: de::Error>(self, v: &str) -> Result<MetodoValidacion, E> {
                match v.to_ascii_lowercase().as_str() {
                    "nfc" => Ok(MetodoValidacion::Nfc),
                    "qr" => Ok(MetodoValidacion::Qr),
                    _ => Err(E::custom("método de validación desconocido")),
                }
            }

            fn visit_u64<E: de::Error>(self, v: u64) -> Result<MetodoValidacion, E> {
                match v {
                    0 => Ok(MetodoValidacion::Nfc),
                    1 => Ok(MetodoValidacion::Qr),
                    _ => Err(E::custom("método de validación desconocido")),
                }
            }

            fn visit_i64<E: de::Error>(self, v: i64) -> Result<MetodoValidacion, E> {
                u64::try_from(v)
                    .map_err(|_| E::custom("método de validación desconocido"))
                    .and_then(|n| self.visit_u64(n))
            }
        }
        d.deserialize_any(V)
    }
}

/// Una fila de `Entregas`, con la ubicación del tacho donde se canjeó (si se canjeó).
#[derive(Debug, Clone, FromRow)]
#[sqlx(rename_all = "PascalCase")]
pub struct Entrega {
    pub id: i32,
    pub fecha_hora: DateTime<Utc>,
    pub foto_path: Option<String>,
    pub estado: String,
    pub material_detectado: Option<String>,
    #[sqlx(rename = "ConfianzaIA")]
    pub confianza_ia: Option<f64>,
    pub motivo_rechazo: Option<String>,
    pub metodo_validacion: Option<String>,
    pub fecha_canje: Option<DateTime<Utc>>,
    pub expira_en: Option<DateTime<Utc>>,
    pub xp_otorgada: i32,
    pub tacho_ubicacion: Option<String>,
}

/// Un tacho activo de una escuela, con los códigos de su sticker NFC y de su QR.
#[derive(Debug, Clone, FromRow)]
#[sqlx(rename_all = "PascalCase")]
pub struct Tacho {
    pub id: i32,
    pub ubicacion: String,
    pub nfc_token: String,
    pub qr_codigo: String,
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn el_metodo_se_lee_como_en_dotnet() {
        let leer = |json: &str| serde_json::from_str::<MetodoValidacion>(json);
        assert_eq!(leer(r#""NFC""#).unwrap(), MetodoValidacion::Nfc);
        assert_eq!(leer(r#""qr""#).unwrap(), MetodoValidacion::Qr);
        assert_eq!(leer("1").unwrap(), MetodoValidacion::Qr);
        assert_eq!(leer("0").unwrap(), MetodoValidacion::Nfc);
        assert!(leer(r#""BLE""#).is_err());
        assert!(leer("2").is_err());
        assert!(leer("-1").is_err());
        assert!(leer("null").is_err());
    }
}
