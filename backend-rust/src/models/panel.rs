//! Filas de las consultas del panel de administración (`AdminController.cs`). Son proyecciones, como los
//! `Select(x => new { ... })` de C#, y salen tal cual en el JSON: mismos nombres y mismo orden de campos.

use chrono::{DateTime, NaiveTime, Utc};
use serde::Serialize;
use sqlx::FromRow;
use utoipa::ToSchema;

use crate::utils::fecha;
use crate::utils::json::serializar_double_opcional;

/// Entregas de un estado (`entregasPorEstado`).
#[derive(Debug, Serialize, FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "PascalCase")]
pub struct CantidadPorEstado {
    /// EnAnalisis, Pendiente, Canjeado o Rechazado.
    pub estado: String,
    pub cantidad: i32,
}

/// Reciclajes canjeados de un material (`reciclajesPorMaterial`).
#[derive(Debug, Serialize, FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "PascalCase")]
pub struct CantidadPorMaterial {
    pub material: String,
    pub cantidad: i32,
}

/// Una escuela en el ranking de reciclajes canjeados.
#[derive(Debug, Serialize, FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "PascalCase")]
pub struct EscuelaEnRanking {
    pub id: i32,
    pub nombre: String,
    pub estudiantes: i32,
    pub reciclajes: i32,
}

/// Una escuela en la lista del panel, con cuántos cursos, recreos y tachos tiene.
#[derive(Debug, Serialize, FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "PascalCase")]
pub struct EscuelaResumen {
    pub id: i32,
    pub nombre: String,
    pub direccion: String,
    pub activa: bool,
    pub cursos: i32,
    pub recreos: i32,
    pub tachos: i32,
}

/// Un curso en el detalle de una escuela.
#[derive(Debug, Serialize, FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "PascalCase")]
pub struct CursoDeEscuela {
    pub id: i32,
    pub nombre: String,
}

/// Un recreo en el detalle de una escuela.
#[derive(Debug, Serialize, FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "PascalCase")]
pub struct RecreoDeEscuela {
    pub id: i32,
    pub nombre: String,
    /// Manana o Tarde.
    pub turno: String,
    /// Normal o Taller.
    pub modalidad: String,
    #[serde(serialize_with = "fecha::serializar_hora")]
    #[schema(value_type = String, example = "10:30:00")]
    pub hora_inicio: NaiveTime,
    #[serde(serialize_with = "fecha::serializar_hora")]
    #[schema(value_type = String, example = "10:45:00")]
    pub hora_fin: NaiveTime,
    /// 0 = domingo … 6 = sábado.
    pub dias_semana: Vec<i32>,
    pub activo: bool,
}

/// Un tacho en el detalle de una escuela.
#[derive(Debug, Serialize, FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "PascalCase")]
pub struct TachoDeEscuela {
    pub id: i32,
    pub ubicacion: String,
    pub nfc_token: String,
    pub qr_codigo: String,
    pub activo: bool,
}

/// Un tacho en la lista del panel, con su escuela y cuántas entregas se canjearon en él.
#[derive(Debug, Serialize, FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "PascalCase")]
pub struct TachoDelPanel {
    pub id: i32,
    pub escuela_id: i32,
    pub escuela: String,
    pub ubicacion: String,
    pub nfc_token: String,
    pub qr_codigo: String,
    pub activo: bool,
    pub canjes: i32,
}

/// Un alumno en la lista del panel.
#[derive(Debug, Serialize, FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "PascalCase")]
pub struct EstudianteDelPanel {
    pub id: i32,
    pub nombre_completo: String,
    pub username: String,
    pub escuela: String,
    pub curso: String,
    /// Manana o Tarde.
    pub turno: String,
    pub xp_banco: i32,
    pub total_reciclajes: i32,
    pub racha_actual: i32,
    pub vidas_racha: i32,
    pub activo: bool,
    #[serde(serialize_with = "fecha::serializar")]
    #[schema(value_type = String, format = DateTime)]
    pub creado_en: DateTime<Utc>,
}

/// Una entrega en la auditoría del panel.
#[derive(Debug, Serialize, FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "PascalCase")]
pub struct EntregaDelPanel {
    pub id: i32,
    #[serde(serialize_with = "fecha::serializar")]
    #[schema(value_type = String, format = DateTime)]
    pub fecha_hora: DateTime<Utc>,
    /// EnAnalisis, Pendiente, Canjeado o Rechazado.
    pub estado: String,
    pub material_detectado: Option<String>,
    #[serde(rename = "confianzaIA", serialize_with = "serializar_double_opcional")]
    #[sqlx(rename = "ConfianzaIA")]
    pub confianza_ia: Option<f64>,
    pub motivo_rechazo: Option<String>,
    /// Ruta de la foto (`/uploads/entregas/...`).
    pub foto_path: Option<String>,
    /// Nombre completo del alumno.
    pub estudiante: String,
    /// Nombre de usuario del alumno.
    pub usuario: String,
    /// Ubicación del tacho donde se canjeó.
    pub tacho: Option<String>,
    /// NFC o QR.
    pub metodo_validacion: Option<String>,
    #[serde(serialize_with = "fecha::serializar_opcional")]
    #[schema(value_type = Option<String>, format = DateTime)]
    pub fecha_canje: Option<DateTime<Utc>>,
    pub xp_otorgada: i32,
}

/// Un grupo en la moderación del panel.
#[derive(Debug, Serialize, FromRow, ToSchema)]
#[serde(rename_all = "camelCase")]
#[sqlx(rename_all = "PascalCase")]
pub struct GrupoDelPanel {
    pub id: i32,
    pub nombre: String,
    pub descripcion: String,
    pub escuela_id: i32,
    /// `null` si la escuela ya no existe.
    pub escuela: Option<String>,
    pub miembros: i32,
    pub mensajes: i32,
    #[serde(serialize_with = "fecha::serializar")]
    #[schema(value_type = String, format = DateTime)]
    pub creado_en: DateTime<Utc>,
}
