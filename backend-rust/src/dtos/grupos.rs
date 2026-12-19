//! Formatos JSON de `/api/grupos` (los mismos que los DTOs de grupos de la API de C#).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use validator::{Validate, ValidationErrors};

use crate::errors::ErrorApi;
use crate::models::{GrupoResumen, Mensaje, Miembro, RolGrupo};
use crate::utils::fecha;
use crate::utils::json::texto_o_vacio;
use crate::utils::query;
use crate::utils::validacion::{largo, largo_maximo, requerido, requerido_con_largo};

fn resultado(errores: ValidationErrors) -> Result<(), ValidationErrors> {
    if errores.is_empty() {
        Ok(())
    } else {
        Err(errores)
    }
}

/// `POST /api/grupos`.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudCrearGrupo {
    /// De 2 a 60 caracteres. `None` si vino `null` o no vino.
    #[serde(default)]
    pub nombre: Option<String>,
    /// Hasta 300 caracteres.
    #[serde(default)]
    pub descripcion: Option<String>,
    /// "catalogo:hoja" o una ruta "/uploads/...".
    #[serde(default)]
    pub imagen: Option<String>,
}

/// `[Required, StringLength(60, MinimumLength = 2)] Nombre`, `[StringLength(300)] Descripcion`.
impl Validate for SolicitudCrearGrupo {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        requerido_con_largo(&mut errores, "nombre", self.nombre.as_deref(), 2, 60);
        if let Some(d) = &self.descripcion {
            largo_maximo(&mut errores, "descripcion", d, 300);
        }
        resultado(errores)
    }
}

/// `PUT /api/grupos/{id}`: lo que venga se cambia (un nombre vacío o con sólo espacios se ignora).
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudEditarGrupo {
    #[serde(default)]
    pub nombre: Option<String>,
    #[serde(default)]
    pub descripcion: Option<String>,
    #[serde(default)]
    pub imagen: Option<String>,
}

/// `[StringLength(60, MinimumLength = 2)] Nombre`, `[StringLength(300)] Descripcion`.
impl Validate for SolicitudEditarGrupo {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        if let Some(n) = &self.nombre {
            largo(&mut errores, "nombre", n, 2, 60);
        }
        if let Some(d) = &self.descripcion {
            largo_maximo(&mut errores, "descripcion", d, 300);
        }
        resultado(errores)
    }
}

/// `PUT /api/grupos/{id}/permisos`.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudPermisos {
    /// Si falta, `false`.
    #[serde(default)]
    pub miembros_pueden_editar: bool,
}

impl Validate for SolicitudPermisos {
    fn validate(&self) -> Result<(), ValidationErrors> {
        Ok(())
    }
}

/// `POST /api/grupos/{id}/miembros`.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudAgregarMiembro {
    #[serde(default, deserialize_with = "texto_o_vacio")]
    pub username: String,
}

/// `[Required] Username`.
impl Validate for SolicitudAgregarMiembro {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        requerido(&mut errores, "username", &self.username);
        resultado(errores)
    }
}

/// `PUT /api/grupos/{id}/miembros/{estudianteId}/rol`.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudCambiarRol {
    /// Administrador o Miembro (también 1 o 2). Si falta, Creador (que no se puede asignar).
    #[serde(default)]
    #[schema(value_type = String, example = "Administrador")]
    pub rol: RolGrupo,
}

impl Validate for SolicitudCambiarRol {
    fn validate(&self) -> Result<(), ValidationErrors> {
        Ok(())
    }
}

/// `POST /api/grupos/{id}/mensajes`.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudMensaje {
    /// De 1 a 1000 caracteres. `None` si vino `null` o no vino.
    #[serde(default)]
    pub texto: Option<String>,
}

/// `[Required, StringLength(1000, MinimumLength = 1)] Texto`.
impl Validate for SolicitudMensaje {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        requerido_con_largo(&mut errores, "texto", self.texto.as_deref(), 1, 1000);
        resultado(errores)
    }
}

/// Un integrante del grupo.
#[derive(Debug, Clone, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct MiembroDto {
    pub estudiante_id: i32,
    pub nombre_completo: String,
    pub username: String,
    pub rol: RolGrupo,
    #[serde(serialize_with = "fecha::serializar")]
    #[schema(value_type = String)]
    pub unido_en: DateTime<Utc>,
}

impl From<&Miembro> for MiembroDto {
    fn from(m: &Miembro) -> Self {
        Self {
            estudiante_id: m.estudiante_id,
            nombre_completo: m.nombre_completo.clone(),
            username: m.username.clone(),
            rol: m.rol.0,
            unido_en: m.unido_en,
        }
    }
}

/// Un grupo en la lista de "mis grupos".
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct GrupoResumenDto {
    pub id: i32,
    pub nombre: String,
    pub descripcion: String,
    pub imagen: Option<String>,
    pub cantidad_miembros: i32,
    pub mi_rol: RolGrupo,
    pub ultimo_mensaje: Option<String>,
    #[serde(serialize_with = "fecha::serializar_opcional")]
    #[schema(value_type = Option<String>)]
    pub ultimo_mensaje_en: Option<DateTime<Utc>>,
}

impl From<GrupoResumen> for GrupoResumenDto {
    fn from(g: GrupoResumen) -> Self {
        Self {
            id: g.id,
            nombre: g.nombre,
            descripcion: g.descripcion,
            imagen: g.imagen,
            cantidad_miembros: g.cantidad_miembros,
            mi_rol: g.mi_rol.0,
            ultimo_mensaje: g.ultimo_mensaje,
            ultimo_mensaje_en: g.ultimo_mensaje_en,
        }
    }
}

/// Un grupo con sus integrantes (creador, administradores y miembros; cada grupo por nombre).
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct GrupoDetalleDto {
    pub id: i32,
    pub nombre: String,
    pub descripcion: String,
    pub imagen: Option<String>,
    pub creador_id: i32,
    pub miembros_pueden_editar: bool,
    pub mi_rol: RolGrupo,
    pub miembros: Vec<MiembroDto>,
}

/// Un mensaje del chat.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct MensajeDto {
    pub id: i64,
    pub autor_id: i32,
    pub autor: String,
    pub texto: String,
    #[serde(serialize_with = "fecha::serializar")]
    #[schema(value_type = String)]
    pub enviado_en: DateTime<Utc>,
}

impl From<Mensaje> for MensajeDto {
    fn from(m: Mensaje) -> Self {
        Self {
            id: m.id,
            autor_id: m.autor_id,
            autor: m.autor,
            texto: m.texto,
            enviado_en: m.enviado_en,
        }
    }
}

/// `?despuesDe=` de los mensajes (`[FromQuery] long? despuesDe`).
pub fn despues_de_desde_query(pares: &[(String, String)]) -> Result<Option<i64>, ErrorApi> {
    let Some(valor) = query::valor(pares, "despuesDe") else {
        return Ok(None);
    };
    query::entero_largo(valor.primero)
        .map(Some)
        .ok_or_else(|| query::no_valido("despuesDe", &valor.intentado))
}

#[cfg(test)]
mod pruebas {
    use serde_json::json;

    use super::*;
    use crate::utils::json_web;

    fn mensajes(r: Result<(), ValidationErrors>) -> Vec<(String, String)> {
        let Err(e) = r else { return vec![] };
        let mut lista: Vec<(String, String)> = e
            .field_errors()
            .iter()
            .flat_map(|(campo, l)| {
                l.iter()
                    .map(|x| (campo.to_string(), x.message.clone().unwrap().to_string()))
            })
            .collect();
        lista.sort();
        lista
    }

    #[test]
    fn crear_valida_como_aspnet() {
        let s: SolicitudCrearGrupo = json_web::leer(json!({})).unwrap();
        assert_eq!(
            mensajes(s.validate()),
            [("nombre".into(), "The Nombre field is required.".into())]
        );
        let s: SolicitudCrearGrupo =
            json_web::leer(json!({"nombre": "a", "descripcion": "x".repeat(301)})).unwrap();
        assert_eq!(
            mensajes(s.validate()),
            [
                ("descripcion".into(), "The field Descripcion must be a string with a maximum length of 300.".into()),
                ("nombre".into(), "The field Nombre must be a string with a minimum length of 2 and a maximum length of 60.".into()),
            ]
        );
        let s: SolicitudCrearGrupo =
            json_web::leer(json!({"Nombre": "Eco", "imagen": null})).unwrap();
        assert!(s.validate().is_ok());
    }

    #[test]
    fn editar_acepta_campos_ausentes_pero_no_un_nombre_corto() {
        let s: SolicitudEditarGrupo = json_web::leer(json!({})).unwrap();
        assert!(s.validate().is_ok());
        let s: SolicitudEditarGrupo = json_web::leer(json!({"nombre": ""})).unwrap();
        assert_eq!(mensajes(s.validate()).len(), 1);
        let s: SolicitudEditarGrupo = json_web::leer(json!({"nombre": "   "})).unwrap();
        assert!(s.validate().is_ok());
    }

    #[test]
    fn mensaje_y_usuario_obligatorios() {
        let s: SolicitudMensaje = json_web::leer(json!({"texto": "  "})).unwrap();
        assert_eq!(
            mensajes(s.validate()),
            [("texto".into(), "The Texto field is required.".into())]
        );
        let s: SolicitudMensaje = json_web::leer(json!({"texto": "x".repeat(1001)})).unwrap();
        assert_eq!(mensajes(s.validate()).len(), 1);
        let s: SolicitudAgregarMiembro = json_web::leer(json!({"username": null})).unwrap();
        assert_eq!(
            mensajes(s.validate()),
            [("username".into(), "The Username field is required.".into())]
        );
    }

    #[test]
    fn rol_y_permisos_por_defecto() {
        let s: SolicitudCambiarRol = json_web::leer(json!({})).unwrap();
        assert_eq!(s.rol, RolGrupo::Creador);
        let s: SolicitudCambiarRol = json_web::leer(json!({"ROL": "administrador"})).unwrap();
        assert_eq!(s.rol, RolGrupo::Administrador);
        let s: SolicitudPermisos = json_web::leer(json!({})).unwrap();
        assert!(!s.miembros_pueden_editar);
        assert!(
            json_web::leer::<SolicitudPermisos>(json!({"miembrosPuedenEditar": "true"})).is_err()
        );
    }

    #[test]
    fn despues_de_como_el_model_binding() {
        let q = |v: &str| despues_de_desde_query(&[("despuesDe".into(), v.into())]);
        assert_eq!(q("15").ok(), Some(Some(15)));
        assert_eq!(q("").ok(), Some(None));
        assert!(
            matches!(q("abc"), Err(ErrorApi::Validacion(e)) if e["despuesDe"] == ["The value 'abc' is not valid."])
        );
    }
}
