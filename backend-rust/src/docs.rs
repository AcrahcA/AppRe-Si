//! Documentación OpenAPI (en la misma dirección que usaba Swashbuckle: /swagger/v1/swagger.json).

use axum::Json;
use utoipa::OpenApi;

#[derive(OpenApi)]
#[openapi(
    info(title = "Re Sí API", version = "v1"),
    paths(crate::handlers::salud::health),
    components(schemas(crate::dtos::salud::RespuestaSalud))
)]
pub struct DocApi;

pub async fn documento() -> Json<utoipa::openapi::OpenApi> {
    Json(DocApi::openapi())
}
