//! Entidades de grupos: `Grupos`, `GrupoMiembros` (con los datos del alumno) y `Mensajes`.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Deserializer, Serialize};
use sqlx::FromRow;
use utoipa::ToSchema;

use crate::utils::enumeracion::{self, EnumDotnet};

/// Rol dentro de un grupo. En la base y en el JSON va con el nombre; el orden es el de C# (los
/// integrantes se listan primero el creador, después los administradores y al final los miembros).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Default, Serialize, ToSchema)]
pub enum RolGrupo {
    /// `default(RolGrupo)` en C#: lo que queda si el pedido no trae el rol.
    #[default]
    Creador,
    Administrador,
    Miembro,
}

impl RolGrupo {
    pub const TODOS: [RolGrupo; 3] = [Self::Creador, Self::Administrador, Self::Miembro];

    pub fn como_texto(self) -> &'static str {
        match self {
            Self::Creador => "Creador",
            Self::Administrador => "Administrador",
            Self::Miembro => "Miembro",
        }
    }

    /// El nombre guardado en la base.
    pub fn desde_texto(texto: &str) -> Option<Self> {
        Self::TODOS
            .into_iter()
            .find(|r| r.como_texto().eq_ignore_ascii_case(texto))
    }

    /// Creador o administrador.
    pub fn administra(self) -> bool {
        matches!(self, Self::Creador | Self::Administrador)
    }
}

impl EnumDotnet for RolGrupo {
    const VALORES: &'static [Self] = &[Self::Creador, Self::Administrador, Self::Miembro];
    const DESCRIPCION: &'static str = "Creador, Administrador o Miembro";
    fn nombre(self) -> &'static str {
        self.como_texto()
    }
}

/// Como el conversor de enums de la API de C# (ver `utils::enumeracion`).
impl<'de> Deserialize<'de> for RolGrupo {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        enumeracion::deserializar(d)
    }
}

#[derive(Debug, Clone, FromRow)]
#[sqlx(rename_all = "PascalCase")]
pub struct Grupo {
    pub id: i32,
    pub escuela_id: i32,
    pub nombre: String,
    pub descripcion: String,
    /// "catalogo:hoja" para imágenes internas o "/uploads/..." si se subió una.
    pub imagen: Option<String>,
    pub creador_id: i32,
    pub miembros_pueden_editar: bool,
}

/// Un integrante del grupo con los datos del alumno.
#[derive(Debug, Clone, FromRow)]
#[sqlx(rename_all = "PascalCase")]
pub struct Miembro {
    pub estudiante_id: i32,
    pub nombre_completo: String,
    pub username: String,
    #[sqlx(try_from = "String")]
    pub rol: RolDeLaBase,
    pub unido_en: DateTime<Utc>,
    pub expo_push_token: Option<String>,
}

/// El rol leído de la columna de texto.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RolDeLaBase(pub RolGrupo);

impl TryFrom<String> for RolDeLaBase {
    type Error = String;

    fn try_from(texto: String) -> Result<Self, String> {
        RolGrupo::desde_texto(&texto)
            .map(Self)
            .ok_or_else(|| format!("rol de grupo desconocido en la base: {texto}"))
    }
}

/// Un grupo del alumno, para la lista de "mis grupos".
#[derive(Debug, Clone, FromRow)]
#[sqlx(rename_all = "PascalCase")]
pub struct GrupoResumen {
    pub id: i32,
    pub nombre: String,
    pub descripcion: String,
    pub imagen: Option<String>,
    pub cantidad_miembros: i32,
    #[sqlx(try_from = "String")]
    pub mi_rol: RolDeLaBase,
    pub ultimo_mensaje: Option<String>,
    pub ultimo_mensaje_en: Option<DateTime<Utc>>,
}

/// Un mensaje del chat del grupo, con el nombre del autor.
#[derive(Debug, Clone, FromRow)]
#[sqlx(rename_all = "PascalCase")]
pub struct Mensaje {
    pub id: i64,
    pub autor_id: i32,
    pub autor: String,
    pub texto: String,
    pub enviado_en: DateTime<Utc>,
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn el_rol_se_lee_como_en_dotnet() {
        let leer = |t: &str| serde_json::from_str::<RolGrupo>(t).ok();
        assert_eq!(leer(r#""Administrador""#), Some(RolGrupo::Administrador));
        assert_eq!(leer(r#""miembro""#), Some(RolGrupo::Miembro));
        assert_eq!(leer("0"), Some(RolGrupo::Creador));
        assert_eq!(leer("2"), Some(RolGrupo::Miembro));
        assert_eq!(leer("3"), None);
        assert_eq!(leer("-1"), None);
        assert_eq!(leer(r#""Jefe""#), None);
        assert_eq!(leer("null"), None);
        assert!(RolGrupo::Creador < RolGrupo::Administrador);
        assert!(RolGrupo::Administrador < RolGrupo::Miembro);
        assert_eq!(
            serde_json::to_string(&RolGrupo::Miembro).unwrap(),
            r#""Miembro""#
        );
    }
}
