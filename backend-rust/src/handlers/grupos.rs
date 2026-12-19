//! `/api/grupos`: grupos de alumnos de una misma escuela, con sus integrantes, roles y mensajes. Sólo
//! alumnos: sin sesión responde 401 y con sesión de administrador 403. Un grupo del que el alumno no es
//! integrante responde 404, como si no existiera.

use indexmap::IndexMap;

use axum::Json;
use axum::extract::{FromRequest, Path, Query, Request, State};
use axum::http::StatusCode;

use crate::dtos::grupos::{
    GrupoDetalleDto, GrupoResumenDto, MensajeDto, SolicitudAgregarMiembro, SolicitudCambiarRol,
    SolicitudCrearGrupo, SolicitudEditarGrupo, SolicitudMensaje, SolicitudPermisos,
    despues_de_desde_query,
};
use crate::errors::{ErrorApi, Resultado};
use crate::estado::EstadoApp;
use crate::middleware::autenticacion::AuthEstudiante;
use crate::middleware::ruta::id_de_ruta;
use crate::services;
use crate::utils::formulario::{self, ArchivoSubido};
use crate::utils::json::{JsonSolicitud, LIMITE_CUERPO};

/// Los grupos del alumno, con su rol, la cantidad de integrantes y el último mensaje.
#[utoipa::path(
    get,
    path = "/api/grupos",
    tag = "Grupos",
    responses(
        (status = 200, description = "Grupos del alumno", body = Vec<GrupoResumenDto>),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn mis_grupos(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
) -> Resultado<Json<Vec<GrupoResumenDto>>> {
    services::grupos::mis_grupos(&app, sesion.id)
        .await
        .map(Json)
}

/// Crea un grupo en la escuela del alumno, que queda como creador.
#[utoipa::path(
    post,
    path = "/api/grupos",
    tag = "Grupos",
    request_body = SolicitudCrearGrupo,
    responses(
        (status = 200, description = "Grupo creado", body = GrupoDetalleDto),
        (status = 400, description = "Datos inválidos"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn crear(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudCrearGrupo>,
) -> Resultado<Json<GrupoDetalleDto>> {
    services::grupos::crear(&app, sesion.id, &solicitud)
        .await
        .map(Json)
}

/// Un grupo con sus integrantes (por rol y después por nombre).
#[utoipa::path(
    get,
    path = "/api/grupos/{id}",
    tag = "Grupos",
    params(("id" = i32, Path, description = "Id del grupo")),
    responses(
        (status = 200, description = "El grupo", body = GrupoDetalleDto),
        (status = 404, description = "No existe o el alumno no es integrante"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn obtener(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Path(id): Path<String>,
) -> Resultado<Json<GrupoDetalleDto>> {
    let id = id_de_ruta(&id)?;
    services::grupos::obtener(&app, sesion.id, id)
        .await
        .map(Json)
}

/// Cambia el nombre, la descripción o la imagen (administradores, o todos si el grupo lo permite).
#[utoipa::path(
    put,
    path = "/api/grupos/{id}",
    tag = "Grupos",
    params(("id" = i32, Path, description = "Id del grupo")),
    request_body = SolicitudEditarGrupo,
    responses(
        (status = 200, description = "El grupo actualizado", body = GrupoDetalleDto),
        (status = 400, description = "Datos inválidos"),
        (status = 404, description = "No existe o el alumno no es integrante"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "No es alumno, o no puede editar el grupo"),
    )
)]
pub async fn editar(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Path(id): Path<String>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudEditarGrupo>,
) -> Resultado<Json<GrupoDetalleDto>> {
    let id = id_de_ruta(&id)?;
    services::grupos::editar(&app, sesion.id, id, &solicitud)
        .await
        .map(Json)
}

/// La imagen del formulario (campo `imagen`).
pub struct ImagenDelFormulario(pub Option<ArchivoSubido>);

impl<S: Send + Sync> FromRequest<S> for ImagenDelFormulario {
    type Rejection = ErrorApi;

    async fn from_request(req: Request, estado: &S) -> Result<Self, ErrorApi> {
        formulario::archivo(req, estado, "imagen", LIMITE_CUERPO)
            .await
            .map(Self)
    }
}

/// Sube una imagen propia para el grupo (mismas reglas que para editarlo).
#[utoipa::path(
    post,
    path = "/api/grupos/{id}/imagen",
    tag = "Grupos",
    params(("id" = i32, Path, description = "Id del grupo")),
    request_body(content = FormularioImagen, content_type = "multipart/form-data"),
    responses(
        (status = 200, description = "El grupo con la imagen nueva", body = GrupoDetalleDto),
        (status = 400, description = "Falta la imagen, no es una imagen válida, pasa de 8 MB o el formulario no se puede leer"),
        (status = 404, description = "No existe o el alumno no es integrante"),
        (status = 415, description = "El pedido no es multipart/form-data"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "No es alumno, o no puede editar el grupo"),
    )
)]
pub async fn subir_imagen(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Path(id): Path<String>,
    ImagenDelFormulario(imagen): ImagenDelFormulario,
) -> Resultado<Json<GrupoDetalleDto>> {
    let id = id_de_ruta(&id)?;
    let imagen = imagen.ok_or_else(|| {
        ErrorApi::Validacion(IndexMap::from([(
            "imagen".to_string(),
            vec!["The imagen field is required.".to_string()],
        )]))
    })?;
    services::grupos::subir_imagen(&app, sesion.id, id, imagen)
        .await
        .map(Json)
}

/// Formulario de `POST /api/grupos/{id}/imagen` (sólo para la documentación).
#[derive(utoipa::ToSchema)]
#[allow(dead_code)]
pub struct FormularioImagen {
    /// Imagen JPG, PNG o WebP de hasta 8 MB.
    #[schema(value_type = String, format = Binary)]
    imagen: Vec<u8>,
}

/// Decide si los integrantes que no son administradores pueden editar el grupo.
#[utoipa::path(
    put,
    path = "/api/grupos/{id}/permisos",
    tag = "Grupos",
    params(("id" = i32, Path, description = "Id del grupo")),
    request_body = SolicitudPermisos,
    responses(
        (status = 204, description = "Permiso guardado"),
        (status = 404, description = "No existe o el alumno no es integrante"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "No es alumno, o no es administrador del grupo"),
    )
)]
pub async fn permisos(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Path(id): Path<String>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudPermisos>,
) -> Resultado<StatusCode> {
    let id = id_de_ruta(&id)?;
    services::grupos::permisos(&app, sesion.id, id, solicitud.miembros_pueden_editar).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Suma a un alumno activo de la misma escuela, por su usuario (sólo administradores).
#[utoipa::path(
    post,
    path = "/api/grupos/{id}/miembros",
    tag = "Grupos",
    params(("id" = i32, Path, description = "Id del grupo")),
    request_body = SolicitudAgregarMiembro,
    responses(
        (status = 200, description = "El grupo con el integrante nuevo", body = GrupoDetalleDto),
        (status = 400, description = "Falta el usuario, o no hay un alumno activo con ese usuario en la escuela"),
        (status = 404, description = "No existe o el alumno no es integrante"),
        (status = 409, description = "Ya es integrante del grupo"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "No es alumno, o no es administrador del grupo"),
    )
)]
pub async fn agregar(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Path(id): Path<String>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudAgregarMiembro>,
) -> Resultado<Json<GrupoDetalleDto>> {
    let id = id_de_ruta(&id)?;
    services::grupos::agregar(&app, sesion.id, id, &solicitud.username)
        .await
        .map(Json)
}

/// Saca a un integrante (administradores) o deja el grupo (uno mismo). Al creador no se lo puede sacar.
#[utoipa::path(
    delete,
    path = "/api/grupos/{id}/miembros/{estudianteId}",
    tag = "Grupos",
    params(
        ("id" = i32, Path, description = "Id del grupo"),
        ("estudianteId" = i32, Path, description = "Id del alumno"),
    ),
    responses(
        (status = 204, description = "Integrante quitado"),
        (status = 400, description = "Es el creador del grupo"),
        (status = 404, description = "El grupo o el integrante no existen"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "No es alumno, o quiere sacar a otro sin ser administrador"),
    )
)]
pub async fn quitar(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Path((id, estudiante_id)): Path<(String, String)>,
) -> Resultado<StatusCode> {
    let id = id_de_ruta(&id)?;
    let estudiante_id = id_de_ruta(&estudiante_id)?;
    services::grupos::quitar(&app, sesion.id, id, estudiante_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Nombra o saca administradores (sólo administradores; el creador no cambia de rol).
#[utoipa::path(
    put,
    path = "/api/grupos/{id}/miembros/{estudianteId}/rol",
    tag = "Grupos",
    params(
        ("id" = i32, Path, description = "Id del grupo"),
        ("estudianteId" = i32, Path, description = "Id del alumno"),
    ),
    request_body = SolicitudCambiarRol,
    responses(
        (status = 204, description = "Rol cambiado"),
        (status = 400, description = "Rol de creador, o el integrante es el creador"),
        (status = 404, description = "El grupo o el integrante no existen"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "No es alumno, o no es administrador del grupo"),
    )
)]
pub async fn cambiar_rol(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Path((id, estudiante_id)): Path<(String, String)>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudCambiarRol>,
) -> Resultado<StatusCode> {
    let id = id_de_ruta(&id)?;
    let estudiante_id = id_de_ruta(&estudiante_id)?;
    services::grupos::cambiar_rol(&app, sesion.id, id, estudiante_id, solicitud.rol).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Los últimos 100 mensajes (o los que llegaron después de `despuesDe`), del más viejo al más nuevo.
#[utoipa::path(
    get,
    path = "/api/grupos/{id}/mensajes",
    tag = "Grupos",
    params(
        ("id" = i32, Path, description = "Id del grupo"),
        ("despuesDe" = Option<i64>, Query, description = "Sólo los mensajes con un id mayor"),
    ),
    responses(
        (status = 200, description = "Mensajes", body = Vec<MensajeDto>),
        (status = 400, description = "despuesDe no es un número"),
        (status = 404, description = "No existe o el alumno no es integrante"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn mensajes(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Path(id): Path<String>,
    Query(query): Query<Vec<(String, String)>>,
) -> Resultado<Json<Vec<MensajeDto>>> {
    let id = id_de_ruta(&id)?;
    let despues_de = despues_de_desde_query(&query)?;
    services::grupos::mensajes(&app, sesion.id, id, despues_de)
        .await
        .map(Json)
}

/// Envía un mensaje al grupo y avisa por push al resto de los integrantes.
#[utoipa::path(
    post,
    path = "/api/grupos/{id}/mensajes",
    tag = "Grupos",
    params(("id" = i32, Path, description = "Id del grupo")),
    request_body = SolicitudMensaje,
    responses(
        (status = 200, description = "Mensaje guardado", body = MensajeDto),
        (status = 400, description = "Texto vacío o de más de 1000 caracteres"),
        (status = 404, description = "No existe o el alumno no es integrante"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un alumno"),
    )
)]
pub async fn enviar(
    State(app): State<EstadoApp>,
    AuthEstudiante(sesion): AuthEstudiante,
    Path(id): Path<String>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudMensaje>,
) -> Resultado<Json<MensajeDto>> {
    let id = id_de_ruta(&id)?;
    let texto = solicitud.texto.as_deref().unwrap_or_default();
    services::grupos::enviar(&app, sesion.id, id, texto)
        .await
        .map(Json)
}
