//! Autenticación: lee el token (cabecera `Authorization: Bearer` o cookie del panel), lo valida y deja
//! la sesión disponible para los handlers. Un token inválido no corta el pedido: sigue como anónimo y
//! sólo las rutas que piden sesión responden 401 (igual que `[Authorize]` en ASP.NET).

use axum::extract::{FromRequestParts, Request, State};
use axum::http::request::Parts;
use axum::middleware::Next;
use axum::response::Response;

use crate::errors::ErrorApi;
use crate::estado::EstadoApp;
use crate::models::Rol;
use crate::services::sesion_admin::{token_bearer, token_de_cookie};
use crate::services::tokens::{self, Sesion};

pub async fn autenticar(State(app): State<EstadoApp>, mut req: Request, next: Next) -> Response {
    let token = token_bearer(req.headers()).or_else(|| token_de_cookie(req.headers()));
    if let Some(sesion) = token.and_then(|t| tokens::validar(&app.config, &t)) {
        req.extensions_mut().insert(sesion);
    }
    next.run(req).await
}

fn sesion_con_rol(parts: &Parts, rol: Rol) -> Result<Sesion, ErrorApi> {
    let sesion = parts
        .extensions
        .get::<Sesion>()
        .cloned()
        .ok_or(ErrorApi::NoAutenticado)?;
    if sesion.rol == rol {
        Ok(sesion)
    } else {
        Err(ErrorApi::SinPermiso)
    }
}

/// Sesión de un administrador. Sin sesión: 401; con sesión de alumno: 403.
pub struct AuthAdmin(pub Sesion);

impl<S: Send + Sync> FromRequestParts<S> for AuthAdmin {
    type Rejection = ErrorApi;

    async fn from_request_parts(parts: &mut Parts, _: &S) -> Result<Self, ErrorApi> {
        sesion_con_rol(parts, Rol::Admin).map(Self)
    }
}

/// Sesión de un alumno. Sin sesión: 401; con sesión de administrador: 403.
pub struct AuthEstudiante(pub Sesion);

impl<S: Send + Sync> FromRequestParts<S> for AuthEstudiante {
    type Rejection = ErrorApi;

    async fn from_request_parts(parts: &mut Parts, _: &S) -> Result<Self, ErrorApi> {
        sesion_con_rol(parts, Rol::Estudiante).map(Self)
    }
}
