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
    ),
    components(schemas(
        crate::dtos::salud::RespuestaSalud,
        crate::dtos::auth::SolicitudLogin,
        crate::dtos::auth::SolicitudRegistro,
        crate::dtos::auth::RespuestaAuth,
        crate::dtos::auth::EstudianteDto,
        crate::dtos::auth::AdministradorDto,
        crate::models::Turno,
    ))
)]
pub struct DocApi;

pub async fn documento() -> Json<utoipa::openapi::OpenApi> {
    Json(DocApi::openapi())
}
