//! Documentación OpenAPI (en la misma dirección que usaba Swashbuckle: /swagger/v1/swagger.json).

use axum::Json;
use utoipa::OpenApi;

#[derive(OpenApi)]
#[openapi(
    info(title = "Re Sí API", version = "v1"),
    paths(
        crate::handlers::salud::health,
        crate::handlers::auth::registrar,
        crate::handlers::auth::login,
        crate::handlers::auth::login_admin,
        crate::handlers::auth::sesion_admin,
        crate::handlers::auth::cerrar_sesion_admin,
        crate::handlers::publico::escuelas,
        crate::handlers::publico::avatares,
        crate::handlers::estudiantes::perfil,
        crate::handlers::estudiantes::dashboard,
        crate::handlers::estudiantes::push_token,
        crate::handlers::estudiantes::tema,
        crate::handlers::recreos::estado,
        crate::handlers::entregas::historial,
        crate::handlers::entregas::obtener,
        crate::handlers::entregas::crear,
        crate::handlers::entregas::canjear,
    ),
    components(schemas(
        crate::dtos::salud::RespuestaSalud,
        crate::dtos::auth::SolicitudLogin,
        crate::dtos::auth::SolicitudRegistro,
        crate::dtos::auth::RespuestaAuth,
        crate::dtos::auth::AdministradorDto,
        crate::dtos::estudiante::EstudianteDto,
        crate::dtos::estudiante::ProgresoHoyDto,
        crate::dtos::estudiante::DashboardDto,
        crate::dtos::estudiante::SolicitudPushToken,
        crate::dtos::estudiante::SolicitudTema,
        crate::dtos::avatares::AvatarDto,
        crate::dtos::avatares::AvatarColeccionDto,
        crate::dtos::publico::CursoDto,
        crate::dtos::publico::EscuelaPublicaDto,
        crate::dtos::recreos::RecreoInfo,
        crate::dtos::recreos::EstadoRecreo,
        crate::dtos::entregas::EntregaDto,
        crate::dtos::entregas::SolicitudCanje,
        crate::dtos::entregas::CanjeDto,
        crate::handlers::entregas::FormularioFoto,
        crate::models::Turno,
        crate::models::ModalidadRecreo,
    ))
)]
pub struct DocApi;

pub async fn documento() -> Json<utoipa::openapi::OpenApi> {
    Json(DocApi::openapi())
}
