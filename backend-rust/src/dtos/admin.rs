//! Formatos JSON del panel de administración (`/api/admin`, `AdminController.cs` y los `...Request` de
//! `Dtos.cs`).
//!
//! En C# los pedidos son `record` con valores por defecto (`bool Activa = true`): si la propiedad no viene,
//! vale ese valor. Las propiedades de texto o lista que no aceptan null (`string Direccion`) son
//! obligatorias para ASP.NET aunque no tengan `[Required]` (ver `validacion::no_nulo`).

use chrono::NaiveTime;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use validator::{Validate, ValidationErrors};

use crate::models::panel::{
    CantidadPorEstado, CantidadPorMaterial, CursoDeEscuela, EntregaDelPanel, EscuelaEnRanking,
    RecreoDeEscuela, TachoDeEscuela,
};
use crate::models::{ModalidadRecreo, Turno};
use crate::utils::fecha;
use crate::utils::validacion::{largo_maximo, no_nulo, requerido, requerido_con_largo, resultado};

fn verdadero() -> bool {
    true
}

// ---------- pedidos ----------

/// `POST /api/admin/escuelas` y `PUT /api/admin/escuelas/{id}`.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudEscuela {
    /// Hasta 200 caracteres.
    #[serde(default)]
    pub nombre: Option<String>,
    /// Hasta 300 caracteres. Obligatoria (puede ser vacía).
    #[serde(default)]
    pub direccion: Option<String>,
    #[serde(default = "verdadero")]
    pub activa: bool,
}

/// `[Required, StringLength(200)] Nombre`, `[StringLength(300)] string Direccion` (no acepta null).
impl Validate for SolicitudEscuela {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        requerido(
            &mut errores,
            "nombre",
            self.nombre.as_deref().unwrap_or_default(),
        );
        if let Some(n) = &self.nombre {
            largo_maximo(&mut errores, "nombre", n, 200);
        }
        if let Some(d) = &self.direccion {
            largo_maximo(&mut errores, "direccion", d, 300);
        }
        no_nulo(&mut errores, "direccion", self.direccion.is_some());
        resultado(errores)
    }
}

/// `POST /api/admin/escuelas/{id}/cursos`.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudCurso {
    /// Hasta 20 caracteres, ej: "5° 1°".
    #[serde(default)]
    pub nombre: Option<String>,
}

/// `[Required, StringLength(20)] Nombre`.
impl Validate for SolicitudCurso {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        requerido(
            &mut errores,
            "nombre",
            self.nombre.as_deref().unwrap_or_default(),
        );
        if let Some(n) = &self.nombre {
            largo_maximo(&mut errores, "nombre", n, 20);
        }
        resultado(errores)
    }
}

/// `POST /api/admin/escuelas/{id}/recreos` y `PUT /api/admin/recreos/{id}`. Las horas son locales de la
/// escuela ("10:30" o "10:30:00"); si no vienen valen 00:00.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudRecreo {
    #[serde(default)]
    pub nombre: Option<String>,
    /// "Manana" o "Tarde" (si no viene, "Manana").
    #[serde(default)]
    pub turno: Turno,
    /// "Normal" o "Taller" (si no viene, "Normal").
    #[serde(default)]
    pub modalidad: ModalidadRecreo,
    #[serde(default, deserialize_with = "fecha::deserializar_hora")]
    #[schema(value_type = String, example = "10:30:00")]
    pub hora_inicio: NaiveTime,
    #[serde(default, deserialize_with = "fecha::deserializar_hora")]
    #[schema(value_type = String, example = "10:45:00")]
    pub hora_fin: NaiveTime,
    /// 0 = domingo … 6 = sábado. Vacío o sin enviar: lunes a viernes. Los repetidos y los que no son de
    /// 0 a 6 se descartan.
    #[serde(default)]
    pub dias_semana: Option<Vec<i32>>,
    #[serde(default = "verdadero")]
    pub activo: bool,
}

/// `[Required] Nombre`.
impl Validate for SolicitudRecreo {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        requerido(
            &mut errores,
            "nombre",
            self.nombre.as_deref().unwrap_or_default(),
        );
        resultado(errores)
    }
}

/// `POST /api/admin/tachos` y `PUT /api/admin/tachos/{id}`. Al crear, un token NFC o código QR vacío se
/// genera solo; al editar, vacío deja el que tenía.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudTacho {
    #[serde(default)]
    pub escuela_id: i32,
    #[serde(default)]
    pub ubicacion: Option<String>,
    #[serde(default)]
    pub nfc_token: Option<String>,
    #[serde(default)]
    pub qr_codigo: Option<String>,
    #[serde(default = "verdadero")]
    pub activo: bool,
}

/// `[Required] Ubicacion`.
impl Validate for SolicitudTacho {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        requerido(
            &mut errores,
            "ubicacion",
            self.ubicacion.as_deref().unwrap_or_default(),
        );
        resultado(errores)
    }
}

/// `POST /api/admin/avatares` y `PUT /api/admin/avatares/{id}`.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudAvatar {
    #[serde(default)]
    pub nombre: Option<String>,
    #[serde(default)]
    pub clase: Option<String>,
    /// Se guarda en minúsculas.
    #[serde(default)]
    pub clave: Option<String>,
    /// Obligatoria (puede ser vacía).
    #[serde(default)]
    pub descripcion: Option<String>,
    /// Exactamente 4 nombres.
    #[serde(default)]
    pub nombres_etapas: Option<Vec<Option<String>>>,
    /// Si es negativo se guarda 0.
    #[serde(default)]
    pub costo_desbloqueo: i32,
    #[serde(default = "verdadero")]
    pub activo: bool,
}

/// `[Required] Nombre`, `[Required] Clase`, `[Required] Clave`, `string Descripcion` y
/// `string[] NombresEtapas` (no aceptan null).
impl Validate for SolicitudAvatar {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        requerido(
            &mut errores,
            "nombre",
            self.nombre.as_deref().unwrap_or_default(),
        );
        requerido(
            &mut errores,
            "clase",
            self.clase.as_deref().unwrap_or_default(),
        );
        requerido(
            &mut errores,
            "clave",
            self.clave.as_deref().unwrap_or_default(),
        );
        no_nulo(&mut errores, "descripcion", self.descripcion.is_some());
        no_nulo(
            &mut errores,
            "nombres_etapas",
            self.nombres_etapas.is_some(),
        );
        resultado(errores)
    }
}

/// `PUT /api/admin/estudiantes/{id}/password`.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SolicitudPassword {
    /// De 6 a 100 caracteres.
    #[serde(default)]
    pub nueva_password: Option<String>,
}

/// `[Required, StringLength(100, MinimumLength = 6)] NuevaPassword`.
impl Validate for SolicitudPassword {
    fn validate(&self) -> Result<(), ValidationErrors> {
        let mut errores = ValidationErrors::new();
        requerido_con_largo(
            &mut errores,
            "nueva_password",
            self.nueva_password.as_deref(),
            6,
            100,
        );
        resultado(errores)
    }
}

// ---------- respuestas ----------

/// `GET /api/admin/estadisticas`.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EstadisticasDto {
    pub escuelas: i32,
    pub estudiantes: i32,
    pub tachos: i32,
    pub grupos: i32,
    pub entregas_por_estado: Vec<CantidadPorEstado>,
    pub reciclajes_por_material: Vec<CantidadPorMaterial>,
    pub ranking_escuelas: Vec<EscuelaEnRanking>,
}

/// `GET /api/admin/escuelas/{id}`: la escuela con sus cursos (por nombre), recreos (por turno y hora de
/// inicio) y tachos (por ubicación).
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EscuelaDetalleDto {
    pub id: i32,
    pub nombre: String,
    pub direccion: String,
    pub activa: bool,
    pub cursos: Vec<CursoDeEscuela>,
    pub recreos: Vec<RecreoDeEscuela>,
    pub tachos: Vec<TachoDeEscuela>,
}

/// Id de lo que se creó.
#[derive(Debug, Serialize, ToSchema)]
pub struct IdDto {
    pub id: i32,
}

/// `POST /api/admin/tachos`: el tacho creado con sus códigos.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TachoCreadoDto {
    pub id: i32,
    pub nfc_token: String,
    pub qr_codigo: String,
}

/// `POST /api/admin/tachos/{id}/regenerar`: los códigos nuevos.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CodigosTachoDto {
    pub nfc_token: String,
    pub qr_codigo: String,
}

/// `GET /api/admin/entregas`: una página de la auditoría.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PaginaEntregasDto {
    /// Cuántas entregas pasan los filtros.
    pub total: i32,
    /// La página pedida, tal como vino (aunque sea 0 o negativa: entonces se muestra la primera).
    pub pagina: i32,
    pub items: Vec<EntregaDelPanel>,
}

/// `GET /api/admin/hora-servidor`.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct HoraServidorDto {
    #[schema(example = "2026-12-19T15:04:05.1234567Z")]
    pub utc: String,
    /// Hora local de las escuelas, sin zona (con "Z" si la zona es UTC).
    #[schema(example = "2026-12-19T12:04:05.1234567")]
    pub local: String,
    #[schema(example = "America/Argentina/Buenos_Aires")]
    pub zona: String,
}

#[cfg(test)]
mod pruebas {
    use serde_json::json;

    use super::*;
    use crate::utils::json_web;

    fn campos(r: Result<(), ValidationErrors>) -> Vec<String> {
        let Err(e) = r else { return vec![] };
        let mut lista: Vec<String> = e
            .field_errors()
            .iter()
            .flat_map(|(campo, l)| {
                l.iter()
                    .map(move |x| format!("{campo}: {}", x.message.clone().unwrap()))
            })
            .collect();
        lista.sort();
        lista
    }

    #[test]
    fn la_escuela_exige_la_direccion_pero_puede_ser_vacia() {
        let s: SolicitudEscuela = json_web::leer(json!({ "nombre": "Escuela" })).unwrap();
        assert!(s.activa);
        assert_eq!(
            campos(s.validate()),
            ["direccion: The Direccion field is required."]
        );
        let s: SolicitudEscuela =
            json_web::leer(json!({ "nombre": "Escuela", "direccion": "", "activa": false }))
                .unwrap();
        assert!(!s.activa);
        assert!(s.validate().is_ok());
        let s: SolicitudEscuela =
            json_web::leer(json!({ "nombre": " ", "direccion": "x".repeat(301) })).unwrap();
        assert_eq!(
            campos(s.validate()),
            [
                "direccion: The field Direccion must be a string with a maximum length of 300.",
                "nombre: The Nombre field is required."
            ]
        );
    }

    #[test]
    fn recreo_con_valores_por_defecto_y_horas() {
        let r: SolicitudRecreo = json_web::leer(json!({ "nombre": "Recreo" })).unwrap();
        assert_eq!(r.turno, Turno::Manana);
        assert_eq!(r.modalidad, ModalidadRecreo::Normal);
        assert_eq!(r.hora_inicio, NaiveTime::MIN);
        assert!(r.activo && r.dias_semana.is_none());
        let r: SolicitudRecreo = json_web::leer(json!({
            "nombre": "Recreo", "turno": "tarde", "modalidad": 1, "horaInicio": "9:05",
            "horaFin": "09:20:00", "diasSemana": [1, "3"]
        }))
        .unwrap();
        assert_eq!(r.turno, Turno::Tarde);
        assert_eq!(r.modalidad, ModalidadRecreo::Taller);
        assert_eq!(r.hora_inicio, NaiveTime::from_hms_opt(9, 5, 0).unwrap());
        assert_eq!(r.dias_semana, Some(vec![1, 3]));
        for malo in [
            json!({ "horaInicio": 900 }),
            json!({ "horaInicio": null }),
            json!({ "horaInicio": "25:00" }),
            json!({ "turno": "Noche" }),
            json!({ "activo": null }),
        ] {
            assert!(
                json_web::leer::<SolicitudRecreo>(malo.clone()).is_err(),
                "{malo}"
            );
        }
    }

    #[test]
    fn avatar_y_password() {
        let a: SolicitudAvatar = json_web::leer(json!({ "nombresEtapas": ["a", null] })).unwrap();
        assert_eq!(
            campos(a.validate()),
            [
                "clase: The Clase field is required.",
                "clave: The Clave field is required.",
                "descripcion: The Descripcion field is required.",
                "nombre: The Nombre field is required."
            ]
        );
        assert_eq!(a.nombres_etapas, Some(vec![Some("a".into()), None]));
        let p: SolicitudPassword = json_web::leer(json!({ "nuevaPassword": "" })).unwrap();
        assert_eq!(
            campos(p.validate()),
            [
                "nueva_password: The NuevaPassword field is required.",
                "nueva_password: The field NuevaPassword must be a string with a minimum length of 6 and a maximum length of 100."
            ]
        );
    }
}
