//! Documentación OpenAPI (en la misma dirección que usaba Swashbuckle: /swagger/v1/swagger.json; la sirve
//! `handlers::swagger`). Como en C#, declara el token JWT ("Bearer") para todas las rutas, así el botón
//! "Authorize" de Swagger UI sirve para probar las rutas con sesión.

use utoipa::openapi::OpenApi as DocumentoOpenApi;
use utoipa::openapi::security::{HttpAuthScheme, HttpBuilder, SecurityRequirement, SecurityScheme};
use utoipa::{Modify, OpenApi};

/// El esquema "Bearer" de `AddSecurityDefinition` y su `AddSecurityRequirement` global.
struct TokenJwt;

impl Modify for TokenJwt {
    fn modify(&self, doc: &mut DocumentoOpenApi) {
        let esquema = HttpBuilder::new()
            .scheme(HttpAuthScheme::Bearer)
            .bearer_format("JWT")
            .description(Some("Pegá el token JWT obtenido en /api/auth/login"))
            .build();
        doc.components
            .get_or_insert_with(Default::default)
            .add_security_scheme("Bearer", SecurityScheme::Http(esquema));
        doc.security = Some(vec![SecurityRequirement::new::<_, _, &str>("Bearer", [])]);
    }
}

#[derive(OpenApi)]
#[openapi(
    info(title = "Re Sí API", version = "v1"),
    modifiers(&TokenJwt),
    paths(
        crate::handlers::salud::health,
        crate::handlers::instalar::perfil_ios,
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
        crate::handlers::entregas::previsualizar,
        crate::handlers::entregas::canjear,
        crate::handlers::avatares::coleccion,
        crate::handlers::avatares::invertir,
        crate::handlers::avatares::activar,
        crate::handlers::avatares::desbloquear,
        crate::handlers::grupos::mis_grupos,
        crate::handlers::grupos::crear,
        crate::handlers::grupos::obtener,
        crate::handlers::grupos::editar,
        crate::handlers::grupos::subir_imagen,
        crate::handlers::grupos::permisos,
        crate::handlers::grupos::agregar,
        crate::handlers::grupos::quitar,
        crate::handlers::grupos::cambiar_rol,
        crate::handlers::grupos::mensajes,
        crate::handlers::grupos::enviar,
        crate::handlers::admin::estadisticas,
        crate::handlers::admin::escuelas,
        crate::handlers::admin::escuela,
        crate::handlers::admin::crear_escuela,
        crate::handlers::admin::editar_escuela,
        crate::handlers::admin::borrar_escuela,
        crate::handlers::admin::crear_curso,
        crate::handlers::admin::borrar_curso,
        crate::handlers::admin::crear_recreo,
        crate::handlers::admin::editar_recreo,
        crate::handlers::admin::borrar_recreo,
        crate::handlers::admin::tachos,
        crate::handlers::admin::crear_tacho,
        crate::handlers::admin::editar_tacho,
        crate::handlers::admin::regenerar_tacho,
        crate::handlers::admin::borrar_tacho,
        crate::handlers::admin::estudiantes,
        crate::handlers::admin::activar_estudiante,
        crate::handlers::admin::cambiar_password,
        crate::handlers::admin::entregas,
        crate::handlers::admin::avatares,
        crate::handlers::admin::crear_avatar,
        crate::handlers::admin::editar_avatar,
        crate::handlers::admin::grupos,
        crate::handlers::admin::borrar_grupo,
        crate::handlers::admin::hora_servidor,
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
        crate::services::vision::Previa,
        crate::services::vision::Caja,
        crate::services::vision::EstadoPrevia,
        crate::dtos::entregas::SolicitudCanje,
        crate::dtos::entregas::CanjeDto,
        crate::handlers::entregas::FormularioFoto,
        crate::dtos::avatares::ColeccionDto,
        crate::dtos::avatares::SolicitudInversion,
        crate::dtos::avatares::ResultadoInversionDto,
        crate::dtos::avatares::InversionDto,
        crate::dtos::avatares::DesbloqueoDto,
        crate::dtos::grupos::SolicitudCrearGrupo,
        crate::dtos::grupos::SolicitudEditarGrupo,
        crate::dtos::grupos::SolicitudPermisos,
        crate::dtos::grupos::SolicitudAgregarMiembro,
        crate::dtos::grupos::SolicitudCambiarRol,
        crate::dtos::grupos::SolicitudMensaje,
        crate::dtos::grupos::MiembroDto,
        crate::dtos::grupos::GrupoResumenDto,
        crate::dtos::grupos::GrupoDetalleDto,
        crate::dtos::grupos::MensajeDto,
        crate::handlers::grupos::FormularioImagen,
        crate::models::RolGrupo,
        crate::models::Turno,
        crate::models::ModalidadRecreo,
        crate::dtos::admin::SolicitudEscuela,
        crate::dtos::admin::SolicitudCurso,
        crate::dtos::admin::SolicitudRecreo,
        crate::dtos::admin::SolicitudTacho,
        crate::dtos::admin::SolicitudAvatar,
        crate::dtos::admin::SolicitudPassword,
        crate::dtos::admin::EstadisticasDto,
        crate::dtos::admin::EscuelaDetalleDto,
        crate::dtos::admin::IdDto,
        crate::dtos::admin::TachoCreadoDto,
        crate::dtos::admin::CodigosTachoDto,
        crate::dtos::admin::PaginaEntregasDto,
        crate::dtos::admin::HoraServidorDto,
        crate::models::panel::CantidadPorEstado,
        crate::models::panel::CantidadPorMaterial,
        crate::models::panel::EscuelaEnRanking,
        crate::models::panel::EscuelaResumen,
        crate::models::panel::CursoDeEscuela,
        crate::models::panel::RecreoDeEscuela,
        crate::models::panel::TachoDeEscuela,
        crate::models::panel::TachoDelPanel,
        crate::models::panel::EstudianteDelPanel,
        crate::models::panel::EntregaDelPanel,
        crate::models::panel::GrupoDelPanel,
        crate::models::Avatar,
    ))
)]
pub struct DocApi;
