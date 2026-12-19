//! Entidades de usuarios: las filas de las tablas `Estudiantes` y `Administradores`.

use chrono::NaiveDate;
use serde::{Deserialize, Deserializer, Serialize};
use sqlx::FromRow;
use utoipa::ToSchema;

use crate::utils::enumeracion::{self, EnumDotnet};

/// Rol de la sesión. Los nombres son los mismos que los de la API de C# (van dentro del JWT).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Rol {
    Estudiante,
    Admin,
}

impl Rol {
    pub fn como_texto(self) -> &'static str {
        match self {
            Self::Estudiante => "Estudiante",
            Self::Admin => "Admin",
        }
    }

    pub fn desde_texto(texto: &str) -> Option<Self> {
        match texto {
            "Estudiante" => Some(Self::Estudiante),
            "Admin" => Some(Self::Admin),
            _ => None,
        }
    }
}

/// Turno del alumno. En la base y en el JSON se llama "Manana" / "Tarde" (sin ñ).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, ToSchema)]
pub enum Turno {
    #[default]
    Manana,
    Tarde,
}

impl Turno {
    pub fn como_texto(self) -> &'static str {
        match self {
            Self::Manana => "Manana",
            Self::Tarde => "Tarde",
        }
    }

    pub fn desde_texto(texto: &str) -> Option<Self> {
        match texto.to_ascii_lowercase().as_str() {
            "manana" => Some(Self::Manana),
            "tarde" => Some(Self::Tarde),
            _ => None,
        }
    }
}

impl EnumDotnet for Turno {
    const VALORES: &'static [Self] = &[Self::Manana, Self::Tarde];
    const DESCRIPCION: &'static str = "\"Manana\" o \"Tarde\"";
    fn nombre(self) -> &'static str {
        self.como_texto()
    }
}

/// Como el conversor de enums de la API de C# (ver `utils::enumeracion`).
impl<'de> Deserialize<'de> for Turno {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        enumeracion::deserializar(d)
    }
}

/// Un alumno, con el nombre de su escuela y de su curso (ya unidos en la consulta).
#[derive(Debug, Clone, FromRow)]
#[sqlx(rename_all = "PascalCase")]
pub struct Estudiante {
    pub id: i32,
    pub nombre_completo: String,
    pub username: String,
    pub password_hash: String,
    pub escuela_id: i32,
    pub curso_id: i32,
    pub turno: String,
    pub xp_banco: i32,
    pub total_reciclajes: i32,
    pub racha_actual: i32,
    pub racha_maxima: i32,
    pub ultimo_dia_racha: Option<NaiveDate>,
    pub vidas_racha: i32,
    pub avatar_base_id: i32,
    pub avatar_activo_id: Option<i32>,
    pub tema_preferido: Option<String>,
    pub activo: bool,
    pub escuela_nombre: String,
    pub curso_nombre: String,
}

#[derive(Debug, Clone, FromRow)]
#[sqlx(rename_all = "PascalCase")]
pub struct Administrador {
    pub id: i32,
    pub username: String,
    pub password_hash: String,
    pub nombre: String,
}
