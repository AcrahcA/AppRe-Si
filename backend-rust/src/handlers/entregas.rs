//! `/api/entregas`: fotos de residuos, su análisis con la IA y el canje en el tacho. Sólo alumnos: sin
//! sesión responde 401 y con sesión de administrador 403, antes de leer el pedido.

use std::collections::BTreeMap;

use axum::Json;
use axum::extract::{FromRequest, Path, Query, Request, State};
use axum::http::StatusCode;

use crate::dtos::entregas::{CanjeDto, EntregaDto, SolicitudCanje, estado_desde_query};
use crate::errors::{ErrorApi, Resultado};
use crate::estado::EstadoApp;
use crate::middleware::autenticacion::AuthEstudiante;
use crate::middleware::ruta::entero_como_dotnet;
use crate::services;
use crate::utils::formulario::{self, ArchivoSubido};
use crate::utils::json::JsonSolicitud;

/// Tamaño máximo del pedido con la foto: la imagen (8 MB) más 64 KB para el resto del formulario,
/// como `[RequestSizeLimit]` en C#.
pub const LIMITE_PEDIDO_FOTO: usize = services::archivos::MAX_BYTES + 64 * 1024;

/// Historial del alumno (regla 9), de la más nueva a la más vieja (hasta 200).
#[utoipa::path(
    get,
    path = "/api/entregas",
    tag = "Entregas",
    params(("estado" = Option<String>, Query, description = "EnAnalisis, Pendiente, Canjeado o Rechazado")),
    responses(
        (status = 200, description = "Entregas del alumno", body = Vec<EntregaDto>),
        (status = 400, description = "Estado desconocido"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn historial(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Query(query): Query<Vec<(String, String)>>,
) -> Resultado<Json<Vec<EntregaDto>>> {
    let estado = estado_desde_query(&query)?;
    services::entregas::historial(&app, sesion.id, estado)
        .await
        .map(Json)
}

/// Una entrega del alumno.
#[utoipa::path(
    get,
    path = "/api/entregas/{id}",
    tag = "Entregas",
    params(("id" = i32, Path, description = "Id de la entrega")),
    responses(
        (status = 200, description = "La entrega", body = EntregaDto),
        (status = 404, description = "No existe o es de otro alumno"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn obtener(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Path(id): Path<String>,
) -> Resultado<Json<EntregaDto>> {
    let id = id_de_ruta(&id)?;
    services::entregas::obtener(&app, sesion.id, id)
        .await
        .map(Json)
}

/// La foto del formulario (campo `foto`).
pub struct FotoDelFormulario(pub Option<ArchivoSubido>);

impl<S: Send + Sync> FromRequest<S> for FotoDelFormulario {
    type Rejection = ErrorApi;

    async fn from_request(req: Request, estado: &S) -> Result<Self, ErrorApi> {
        formulario::archivo(req, estado, "foto", LIMITE_PEDIDO_FOTO)
            .await
            .map(Self)
    }
}

/// Recibe la foto sacada con la cámara (la app no deja elegir de la galería, regla 3) y la valida con
/// la IA. Fuera del recreo responde 422 con la entrega rechazada, para que la app la muestre.
#[utoipa::path(
    post,
    path = "/api/entregas",
    tag = "Entregas",
    request_body(content = FormularioFoto, content_type = "multipart/form-data"),
    responses(
        (status = 200, description = "Entrega analizada (Pendiente o Rechazado)", body = EntregaDto),
        (status = 400, description = "Falta la foto, no es una imagen válida, el formulario no se puede leer o pasa de 8 MB + 64 KB"),
        (status = 409, description = "Ya tiene 5 residuos sin validar"),
        (status = 415, description = "El pedido no es multipart/form-data"),
        (status = 422, description = "Fuera del horario de recreo", body = EntregaDto),
        (status = 429, description = "Más de 6 fotos por minuto"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn crear(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    FotoDelFormulario(foto): FotoDelFormulario,
) -> Resultado<(StatusCode, Json<EntregaDto>)> {
    let foto = foto.ok_or_else(|| {
        ErrorApi::Validacion(BTreeMap::from([(
            "foto".to_string(),
            vec!["The foto field is required.".to_string()],
        )]))
    })?;
    let (estado, entrega) = services::entregas::crear(&app, sesion.id, foto).await?;
    Ok((estado, Json(entrega)))
}

/// Formulario de `POST /api/entregas` (sólo para la documentación).
#[derive(utoipa::ToSchema)]
#[allow(dead_code)]
pub struct FormularioFoto {
    /// Foto JPG, PNG o WebP de hasta 8 MB.
    #[schema(value_type = String, format = Binary)]
    foto: Vec<u8>,
}

/// Canje presencial en el tacho (NFC o QR): libera la experiencia (regla 4).
#[utoipa::path(
    post,
    path = "/api/entregas/{id}/canje",
    tag = "Entregas",
    params(("id" = i32, Path, description = "Id de la entrega")),
    request_body = SolicitudCanje,
    responses(
        (status = 200, description = "Entrega canjeada y progreso nuevo del alumno", body = CanjeDto),
        (status = 400, description = "No está pendiente, venció o el código no es de un tacho de la escuela"),
        (status = 404, description = "Entrega no encontrada"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn canjear(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Path(id): Path<String>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudCanje>,
) -> Resultado<Json<CanjeDto>> {
    let id = id_de_ruta(&id)?;
    services::entregas::canjear(&app, sesion.id, id, solicitud.metodo, &solicitud.codigo)
        .await
        .map(Json)
}

/// El `{id:int}` de las rutas de C# (la capa `middleware::ruta::id_entero` ya lo revisó antes de pedir la
/// sesión): si no es un número entero, la ruta no existe (404 sin cuerpo).
fn id_de_ruta(texto: &str) -> Result<i32, ErrorApi> {
    entero_como_dotnet(texto).ok_or(ErrorApi::RutaInexistente)
}
