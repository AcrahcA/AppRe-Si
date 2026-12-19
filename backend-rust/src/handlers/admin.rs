//! `/api/admin`: el panel web de administración (`AdminController.cs`). Sólo administradores: sin sesión
//! responde 401 y con sesión de alumno 403. El panel manda la sesión en la cookie `resi_admin` (con la
//! cabecera anti-CSRF en los cambios); también sirve `Authorization: Bearer`.

use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;

use crate::dtos::admin::{
    CodigosTachoDto, EscuelaDetalleDto, EstadisticasDto, HoraServidorDto, IdDto, PaginaEntregasDto,
    SolicitudAvatar, SolicitudCurso, SolicitudEscuela, SolicitudPassword, SolicitudRecreo,
    SolicitudTacho, TachoCreadoDto,
};
use crate::dtos::entregas::estado_desde_query;
use crate::errors::{ErrorApi, Resultado};
use crate::estado::EstadoApp;
use crate::middleware::autenticacion::AuthAdmin;
use crate::middleware::ruta::id_de_ruta;
use crate::models::Avatar;
use crate::models::panel::{EscuelaResumen, EstudianteDelPanel, GrupoDelPanel, TachoDelPanel};
use crate::services::admin;
use crate::utils::json::JsonSolicitud;
use crate::utils::query;

type ParametrosQuery = Query<Vec<(String, String)>>;

/// `[FromQuery] int? escuelaId`.
fn escuela_desde_query(pares: &[(String, String)]) -> Result<Option<i32>, ErrorApi> {
    let Some(valor) = query::valor(pares, "escuelaId") else {
        return Ok(None);
    };
    query::entero(valor.primero)
        .map(Some)
        .ok_or_else(|| query::no_valido("escuelaId", &valor.intentado))
}

// ---------- estadísticas ----------

/// Totales, entregas por estado, reciclajes por material y ranking de escuelas.
#[utoipa::path(
    get,
    path = "/api/admin/estadisticas",
    tag = "Admin",
    responses(
        (status = 200, description = "Estadísticas", body = EstadisticasDto),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn estadisticas(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
) -> Resultado<Json<EstadisticasDto>> {
    admin::estadisticas(&app).await.map(Json)
}

// ---------- escuelas ----------

/// Todas las escuelas por nombre, con cuántos cursos, recreos y tachos tienen.
#[utoipa::path(
    get,
    path = "/api/admin/escuelas",
    tag = "Admin",
    responses(
        (status = 200, description = "Escuelas", body = Vec<EscuelaResumen>),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn escuelas(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
) -> Resultado<Json<Vec<EscuelaResumen>>> {
    admin::escuelas(&app).await.map(Json)
}

/// Una escuela con sus cursos, recreos y tachos.
#[utoipa::path(
    get,
    path = "/api/admin/escuelas/{id}",
    tag = "Admin",
    params(("id" = i32, Path, description = "Id de la escuela")),
    responses(
        (status = 200, description = "Escuela", body = EscuelaDetalleDto),
        (status = 404, description = "No existe"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn escuela(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(id): Path<String>,
) -> Resultado<Json<EscuelaDetalleDto>> {
    admin::escuela(&app, id_de_ruta(&id)?).await.map(Json)
}

#[utoipa::path(
    post,
    path = "/api/admin/escuelas",
    tag = "Admin",
    request_body = SolicitudEscuela,
    responses(
        (status = 200, description = "Escuela creada", body = IdDto),
        (status = 400, description = "Datos inválidos"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn crear_escuela(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudEscuela>,
) -> Resultado<Json<IdDto>> {
    admin::crear_escuela(&app, solicitud).await.map(Json)
}

#[utoipa::path(
    put,
    path = "/api/admin/escuelas/{id}",
    tag = "Admin",
    params(("id" = i32, Path, description = "Id de la escuela")),
    request_body = SolicitudEscuela,
    responses(
        (status = 204, description = "Escuela guardada"),
        (status = 400, description = "Datos inválidos"),
        (status = 404, description = "No existe"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn editar_escuela(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(id): Path<String>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudEscuela>,
) -> Resultado<StatusCode> {
    admin::editar_escuela(&app, id_de_ruta(&id)?, solicitud).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Borra una escuela sin alumnos (con sus cursos, recreos y tachos).
#[utoipa::path(
    delete,
    path = "/api/admin/escuelas/{id}",
    tag = "Admin",
    params(("id" = i32, Path, description = "Id de la escuela")),
    responses(
        (status = 204, description = "Escuela borrada"),
        (status = 400, description = "Tiene alumnos: hay que desactivarla"),
        (status = 404, description = "No existe"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn borrar_escuela(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(id): Path<String>,
) -> Resultado<StatusCode> {
    admin::borrar_escuela(&app, id_de_ruta(&id)?).await?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- cursos ----------

#[utoipa::path(
    post,
    // `escuelaId`, como en C# (el ruteo de axum lo llama `id`: comparte el segmento con
    // `/api/admin/escuelas/{id}`)
    path = "/api/admin/escuelas/{escuelaId}/cursos",
    tag = "Admin",
    params(("escuelaId" = i32, Path, description = "Id de la escuela")),
    request_body = SolicitudCurso,
    responses(
        (status = 200, description = "Curso creado", body = IdDto),
        (status = 400, description = "Datos inválidos"),
        (status = 404, description = "La escuela no existe"),
        (status = 409, description = "El curso ya existe"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn crear_curso(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(escuela_id): Path<String>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudCurso>,
) -> Resultado<Json<IdDto>> {
    admin::crear_curso(&app, id_de_ruta(&escuela_id)?, solicitud)
        .await
        .map(Json)
}

#[utoipa::path(
    delete,
    path = "/api/admin/cursos/{id}",
    tag = "Admin",
    params(("id" = i32, Path, description = "Id del curso")),
    responses(
        (status = 204, description = "Curso borrado"),
        (status = 400, description = "Tiene alumnos"),
        (status = 404, description = "No existe"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn borrar_curso(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(id): Path<String>,
) -> Resultado<StatusCode> {
    admin::borrar_curso(&app, id_de_ruta(&id)?).await?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- recreos ----------

#[utoipa::path(
    post,
    // `escuelaId`, como en C# (el ruteo de axum lo llama `id`: comparte el segmento con
    // `/api/admin/escuelas/{id}`)
    path = "/api/admin/escuelas/{escuelaId}/recreos",
    tag = "Admin",
    params(("escuelaId" = i32, Path, description = "Id de la escuela")),
    request_body = SolicitudRecreo,
    responses(
        (status = 200, description = "Recreo creado", body = IdDto),
        (status = 400, description = "Datos inválidos o la hora de fin no es posterior al inicio"),
        (status = 404, description = "La escuela no existe"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn crear_recreo(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(escuela_id): Path<String>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudRecreo>,
) -> Resultado<Json<IdDto>> {
    admin::crear_recreo(&app, id_de_ruta(&escuela_id)?, solicitud)
        .await
        .map(Json)
}

#[utoipa::path(
    put,
    path = "/api/admin/recreos/{id}",
    tag = "Admin",
    params(("id" = i32, Path, description = "Id del recreo")),
    request_body = SolicitudRecreo,
    responses(
        (status = 204, description = "Recreo guardado"),
        (status = 400, description = "Datos inválidos o la hora de fin no es posterior al inicio"),
        (status = 404, description = "No existe"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn editar_recreo(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(id): Path<String>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudRecreo>,
) -> Resultado<StatusCode> {
    admin::editar_recreo(&app, id_de_ruta(&id)?, solicitud).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    delete,
    path = "/api/admin/recreos/{id}",
    tag = "Admin",
    params(("id" = i32, Path, description = "Id del recreo")),
    responses(
        (status = 204, description = "Recreo borrado"),
        (status = 404, description = "No existe"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn borrar_recreo(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(id): Path<String>,
) -> Resultado<StatusCode> {
    admin::borrar_recreo(&app, id_de_ruta(&id)?).await?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- tachos ----------

/// Tachos de todas las escuelas (o de una), con cuántas entregas se canjearon en cada uno.
#[utoipa::path(
    get,
    path = "/api/admin/tachos",
    tag = "Admin",
    params(("escuelaId" = Option<i32>, Query, description = "Sólo los de esta escuela")),
    responses(
        (status = 200, description = "Tachos", body = Vec<TachoDelPanel>),
        (status = 400, description = "escuelaId no es un número"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn tachos(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Query(query): ParametrosQuery,
) -> Resultado<Json<Vec<TachoDelPanel>>> {
    let escuela_id = escuela_desde_query(&query)?;
    admin::tachos(&app, escuela_id).await.map(Json)
}

/// Crea un tacho. Si no se indican, el token NFC y el código QR se generan solos.
#[utoipa::path(
    post,
    path = "/api/admin/tachos",
    tag = "Admin",
    request_body = SolicitudTacho,
    responses(
        (status = 200, description = "Tacho creado", body = TachoCreadoDto),
        (status = 400, description = "Datos inválidos o escuela inexistente"),
        (status = 409, description = "El token NFC o el código QR ya existen"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn crear_tacho(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudTacho>,
) -> Resultado<Json<TachoCreadoDto>> {
    admin::crear_tacho(&app, solicitud).await.map(Json)
}

#[utoipa::path(
    put,
    path = "/api/admin/tachos/{id}",
    tag = "Admin",
    params(("id" = i32, Path, description = "Id del tacho")),
    request_body = SolicitudTacho,
    responses(
        (status = 204, description = "Tacho guardado"),
        (status = 400, description = "Datos inválidos"),
        (status = 404, description = "No existe"),
        (status = 409, description = "El token NFC o el código QR ya existen (o la escuela no existe)"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn editar_tacho(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(id): Path<String>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudTacho>,
) -> Resultado<StatusCode> {
    admin::editar_tacho(&app, id_de_ruta(&id)?, solicitud).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Genera un token NFC y un código QR nuevos (los stickers viejos dejan de servir).
#[utoipa::path(
    post,
    path = "/api/admin/tachos/{id}/regenerar",
    tag = "Admin",
    params(("id" = i32, Path, description = "Id del tacho")),
    responses(
        (status = 200, description = "Códigos nuevos", body = CodigosTachoDto),
        (status = 404, description = "No existe"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn regenerar_tacho(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(id): Path<String>,
) -> Resultado<Json<CodigosTachoDto>> {
    admin::regenerar_tacho(&app, id_de_ruta(&id)?)
        .await
        .map(Json)
}

/// Borra un tacho; si ya se canjearon entregas en él, lo da de baja.
#[utoipa::path(
    delete,
    path = "/api/admin/tachos/{id}",
    tag = "Admin",
    params(("id" = i32, Path, description = "Id del tacho")),
    responses(
        (status = 204, description = "Tacho borrado o dado de baja"),
        (status = 404, description = "No existe"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn borrar_tacho(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(id): Path<String>,
) -> Resultado<StatusCode> {
    admin::borrar_tacho(&app, id_de_ruta(&id)?).await?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- alumnos ----------

/// Hasta 500 alumnos por nombre, de todas las escuelas o de una, buscando en nombre y usuario.
#[utoipa::path(
    get,
    path = "/api/admin/estudiantes",
    tag = "Admin",
    params(
        ("escuelaId" = Option<i32>, Query, description = "Sólo los de esta escuela"),
        ("buscar" = Option<String>, Query, description = "Texto del nombre completo o del usuario"),
    ),
    responses(
        (status = 200, description = "Alumnos", body = Vec<EstudianteDelPanel>),
        (status = 400, description = "escuelaId no es un número"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn estudiantes(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Query(query): ParametrosQuery,
) -> Resultado<Json<Vec<EstudianteDelPanel>>> {
    let escuela_id = escuela_desde_query(&query)?;
    let buscar = query::valor(&query, "buscar").map(|v| v.primero);
    admin::estudiantes(&app, escuela_id, buscar).await.map(Json)
}

/// Activa (`valor=true`) o desactiva a un alumno; sin `valor`, lo desactiva.
#[utoipa::path(
    put,
    path = "/api/admin/estudiantes/{id}/activo",
    tag = "Admin",
    params(
        ("id" = i32, Path, description = "Id del alumno"),
        ("valor" = Option<bool>, Query, description = "true o false (si no viene, false)"),
    ),
    responses(
        (status = 204, description = "Guardado"),
        (status = 400, description = "valor no es true ni false"),
        (status = 404, description = "No existe"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn activar_estudiante(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(id): Path<String>,
    Query(query): ParametrosQuery,
) -> Resultado<StatusCode> {
    let id = id_de_ruta(&id)?;
    let valor = match query::requerido(&query, "valor")? {
        None => false,
        Some(v) => {
            query::booleano(v.primero).ok_or_else(|| query::no_valido("valor", &v.intentado))?
        }
    };
    admin::activar_estudiante(&app, id, valor).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Le pone una contraseña nueva a un alumno.
#[utoipa::path(
    put,
    path = "/api/admin/estudiantes/{id}/password",
    tag = "Admin",
    params(("id" = i32, Path, description = "Id del alumno")),
    request_body = SolicitudPassword,
    responses(
        (status = 204, description = "Contraseña cambiada"),
        (status = 400, description = "Contraseña inválida (de 6 a 100 caracteres)"),
        (status = 404, description = "No existe"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn cambiar_password(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(id): Path<String>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudPassword>,
) -> Resultado<StatusCode> {
    admin::cambiar_password(&app, id_de_ruta(&id)?, solicitud).await?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- auditoría de entregas ----------

/// Entregas de todas las escuelas, de a 50, de la más nueva a la más vieja.
#[utoipa::path(
    get,
    path = "/api/admin/entregas",
    tag = "Admin",
    params(
        ("escuelaId" = Option<i32>, Query, description = "Sólo las de esta escuela"),
        ("estado" = Option<String>, Query, description = "EnAnalisis, Pendiente, Canjeado o Rechazado"),
        ("pagina" = Option<i32>, Query, description = "Desde 1 (si no viene, 1)"),
    ),
    responses(
        (status = 200, description = "Página de entregas", body = PaginaEntregasDto),
        (status = 400, description = "Algún parámetro no es válido"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn entregas(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Query(query): ParametrosQuery,
) -> Resultado<Json<PaginaEntregasDto>> {
    let escuela_id = escuela_desde_query(&query);
    let estado = estado_desde_query(&query);
    let pagina = query::requerido(&query, "pagina").and_then(|v| match v {
        None => Ok(1),
        Some(v) => query::entero(v.primero).ok_or_else(|| query::no_valido("pagina", &v.intentado)),
    });
    match (escuela_id, estado, pagina) {
        (Ok(escuela_id), Ok(estado), Ok(pagina)) => {
            admin::entregas(&app, escuela_id, estado, pagina)
                .await
                .map(Json)
        }
        (escuela_id, estado, pagina) => Err(query::juntar(
            [escuela_id.err(), estado.err(), pagina.err()]
                .into_iter()
                .flatten(),
        )),
    }
}

// ---------- avatares ----------

/// Todo el catálogo de avatares (activos e inactivos), por id.
#[utoipa::path(
    get,
    path = "/api/admin/avatares",
    tag = "Admin",
    responses(
        (status = 200, description = "Avatares", body = Vec<Avatar>),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn avatares(State(app): State<EstadoApp>, _: AuthAdmin) -> Resultado<Json<Vec<Avatar>>> {
    admin::avatares(&app).await.map(Json)
}

#[utoipa::path(
    post,
    path = "/api/admin/avatares",
    tag = "Admin",
    request_body = SolicitudAvatar,
    responses(
        (status = 200, description = "Avatar creado", body = IdDto),
        (status = 400, description = "Datos inválidos o no son 4 etapas"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn crear_avatar(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudAvatar>,
) -> Resultado<Json<IdDto>> {
    admin::crear_avatar(&app, solicitud).await.map(Json)
}

#[utoipa::path(
    put,
    path = "/api/admin/avatares/{id}",
    tag = "Admin",
    params(("id" = i32, Path, description = "Id del avatar")),
    request_body = SolicitudAvatar,
    responses(
        (status = 204, description = "Avatar guardado"),
        (status = 400, description = "Datos inválidos o no son 4 etapas"),
        (status = 404, description = "No existe"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn editar_avatar(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(id): Path<String>,
    JsonSolicitud(solicitud): JsonSolicitud<SolicitudAvatar>,
) -> Resultado<StatusCode> {
    admin::editar_avatar(&app, id_de_ruta(&id)?, solicitud).await?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- grupos ----------

/// Todos los grupos (del más nuevo al más viejo), para moderarlos.
#[utoipa::path(
    get,
    path = "/api/admin/grupos",
    tag = "Admin",
    responses(
        (status = 200, description = "Grupos", body = Vec<GrupoDelPanel>),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn grupos(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
) -> Resultado<Json<Vec<GrupoDelPanel>>> {
    admin::grupos(&app).await.map(Json)
}

/// Borra un grupo con sus mensajes e integrantes.
#[utoipa::path(
    delete,
    path = "/api/admin/grupos/{id}",
    tag = "Admin",
    params(("id" = i32, Path, description = "Id del grupo")),
    responses(
        (status = 204, description = "Grupo borrado"),
        (status = 404, description = "No existe"),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn borrar_grupo(
    State(app): State<EstadoApp>,
    _: AuthAdmin,
    Path(id): Path<String>,
) -> Resultado<StatusCode> {
    admin::borrar_grupo(&app, id_de_ruta(&id)?).await?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- hora del servidor ----------

/// Hora UTC, hora local de las escuelas y zona horaria (para revisar los recreos).
#[utoipa::path(
    get,
    path = "/api/admin/hora-servidor",
    tag = "Admin",
    responses(
        (status = 200, description = "Hora del servidor", body = HoraServidorDto),
        (status = 401, description = "Sin sesión"),
        (status = 403, description = "La sesión no es de un administrador"),
    )
)]
pub async fn hora_servidor(State(app): State<EstadoApp>, _: AuthAdmin) -> Json<HoraServidorDto> {
    Json(admin::hora_servidor(&app))
}
