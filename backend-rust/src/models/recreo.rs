//! Entidades de recreos: las filas de la tabla `Recreos`.

use chrono::NaiveTime;
use serde::{Deserialize, Deserializer, Serialize};
use sqlx::FromRow;
use utoipa::ToSchema;

use crate::utils::enumeracion::{self, EnumDotnet};

/// Modalidad del recreo. En la base y en el JSON se llama "Normal" / "Taller".
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, ToSchema)]
pub enum ModalidadRecreo {
    #[default]
    Normal,
    Taller,
}

impl ModalidadRecreo {
    pub fn como_texto(self) -> &'static str {
        match self {
            Self::Normal => "Normal",
            Self::Taller => "Taller",
        }
    }

    pub fn desde_texto(texto: &str) -> Option<Self> {
        match texto.to_ascii_lowercase().as_str() {
            "normal" => Some(Self::Normal),
            "taller" => Some(Self::Taller),
            _ => None,
        }
    }
}

impl EnumDotnet for ModalidadRecreo {
    const VALORES: &'static [Self] = &[Self::Normal, Self::Taller];
    const DESCRIPCION: &'static str = "\"Normal\" o \"Taller\"";
    fn nombre(self) -> &'static str {
        self.como_texto()
    }
}

/// Como el conversor de enums de la API de C# (ver `utils::enumeracion`).
impl<'de> Deserialize<'de> for ModalidadRecreo {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        enumeracion::deserializar(d)
    }
}

/// Ventana horaria de recreo de una escuela (hora local de la escuela).
#[derive(Debug, Clone, FromRow)]
#[sqlx(rename_all = "PascalCase")]
pub struct Recreo {
    pub id: i32,
    pub escuela_id: i32,
    pub nombre: String,
    pub turno: String,
    pub modalidad: String,
    pub hora_inicio: NaiveTime,
    pub hora_fin: NaiveTime,
    /// Días habilitados (0 = domingo … 6 = sábado).
    pub dias_semana: Vec<i32>,
    pub activo: bool,
}
