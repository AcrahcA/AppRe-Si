//! `/api/entregas`: fotos de residuos, su análisis con la IA y el canje en el tacho. Sólo alumnos: sin
//! sesión responde 401 y con sesión de administrador 403, antes de leer el pedido.

use indexmap::IndexMap;

use axum::Json;
use axum::extract::{FromRequest, Path, Query, Request, State};
use axum::http::StatusCode;

use crate::dtos::entregas::{CanjeDto, EntregaDto, SolicitudCanje, estado_desde_query};
use crate::errors::{ErrorApi, Resultado};
use crate::estado::EstadoApp;
use crate::middleware::autenticacion::AuthEstudiante;
use crate::middleware::ruta::id_de_ruta;
use crate::services;
use crate::services::vision::Previa;
use crate::utils::formulario::{self, ArchivoSubido};
use crate::utils::json::JsonSolicitud;

/// Tamaño máximo del pedido con la foto: la imagen (8 MB) más 64 KB para el resto del formulario,
/// como `[RequestSizeLimit]` en C#.
pub const LIMITE_PEDIDO_FOTO: usize = services::archivos::MAX_BYTES + 64 * 1024;

/// Tamaño máximo del pedido de la vista previa: son cuadros chicos (unos 20–40 KB), así que 1 MB sobra.
pub const LIMITE_PEDIDO_PREVIA: usize = 1024 * 1024;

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
        ErrorApi::Validacion(IndexMap::from([(
            "foto".to_string(),
            vec!["The foto field is required.".to_string()],
        )]))
    })?;
    let (estado, entrega) = services::entregas::crear(&app, sesion.id, foto).await?;
    Ok((estado, Json(entrega)))
}

/// La foto chica de la vista previa (campo `foto`), con un tope de tamaño mucho menor.
pub struct FotoPrevia(pub Option<ArchivoSubido>);

impl<S: Send + Sync> FromRequest<S> for FotoPrevia {
    type Rejection = ErrorApi;

    async fn from_request(req: Request, estado: &S) -> Result<Self, ErrorApi> {
        formulario::archivo(req, estado, "foto", LIMITE_PEDIDO_PREVIA)
            .await
            .map(Self)
    }
}

/// Vista previa de la cámara: la app manda un cuadro chico cada ~1,5 s y recibe el recuadro del residuo y
/// un aviso (listo, acercar, alejar, poco claro…). No guarda la foto ni crea ninguna entrega.
#[utoipa::path(
    post,
    path = "/api/entregas/previsualizar",
    tag = "Entregas",
    request_body(content = FormularioFoto, content_type = "multipart/form-data"),
    responses(
        (status = 200, description = "Lo que se ve en el cuadro", body = Previa),
        (status = 400, description = "Falta la foto o no es una imagen válida"),
        (status = 415, description = "El pedido no es multipart/form-data"),
        (status = 429, description = "Más de 50 cuadros por minuto"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn previsualizar(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    FotoPrevia(foto): FotoPrevia,
) -> Resultado<Json<Previa>> {
    let foto = foto.ok_or_else(|| {
        ErrorApi::Validacion(IndexMap::from([(
            "foto".to_string(),
            vec!["The foto field is required.".to_string()],
        )]))
    })?;
    services::entregas::previsualizar(&app, sesion.id, foto)
        .await
        .map(Json)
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
