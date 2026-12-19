//! Autenticación: lee el token (cabecera `Authorization: Bearer` o cookie del panel), lo valida y deja
//! la sesión disponible para los handlers. Un token inválido no corta el pedido: sigue como anónimo y
//! sólo las rutas que piden sesión responden 401 (igual que `[Authorize]` en ASP.NET), con
//! `WWW-Authenticate: Bearer error="invalid_token"` y el motivo, como ASP.NET.

use axum::extract::{FromRequestParts, Request, State};
use axum::http::Extensions;
use axum::http::request::Parts;
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

use crate::errors::ErrorApi;
use crate::estado::EstadoApp;
use crate::models::Rol;
use crate::services::sesion_admin::{token_bearer, token_de_cookie};
use crate::services::tokens::{self, Sesion};

/// El pedido traía un token que no sirve, con el motivo que da ASP.NET (si da alguno).
#[derive(Debug, Clone)]
struct TokenRechazado(Option<String>);

pub async fn autenticar(State(app): State<EstadoApp>, mut req: Request, next: Next) -> Response {
    let token = token_bearer(req.headers()).or_else(|| token_de_cookie(req.headers()));
    if let Some(token) = token {
        match tokens::verificar(&app.config, &token) {
            Ok(sesion) => {
                req.extensions_mut().insert(sesion);
            }
            Err(motivo) => {
                req.extensions_mut().insert(TokenRechazado(motivo));
            }
        }
    }
    next.run(req).await
}

fn sesion_con_rol(extensiones: &Extensions, rol: Rol) -> Result<Sesion, ErrorApi> {
    let sesion = extensiones.get::<Sesion>().cloned().ok_or_else(|| {
        match extensiones.get::<TokenRechazado>() {
            Some(TokenRechazado(motivo)) => ErrorApi::TokenInvalido(motivo.clone()),
            None => ErrorApi::NoAutenticado,
        }
    })?;
    if sesion.rol == rol {
        Ok(sesion)
    } else {
        Err(ErrorApi::SinPermiso)
    }
}

/// Capa para un grupo de rutas de alumnos: responde 401/403 antes que el límite de frecuencia, porque
/// en ASP.NET la autorización corre antes que el limitador (un pedido sin sesión no consume el cupo y
/// nunca recibe 429 en lugar de 401). Los handlers igual toman la sesión con `AuthEstudiante`.
pub async fn solo_estudiantes(req: Request, next: Next) -> Response {
    match sesion_con_rol(req.extensions(), Rol::Estudiante) {
        Ok(_) => next.run(req).await,
        Err(e) => e.into_response(),
    }
}

/// Lo mismo que `solo_estudiantes`, para las rutas del panel de administración.
pub async fn solo_admins(req: Request, next: Next) -> Response {
    match sesion_con_rol(req.extensions(), Rol::Admin) {
        Ok(_) => next.run(req).await,
        Err(e) => e.into_response(),
    }
}

/// Sesión de un administrador. Sin sesión: 401; con sesión de alumno: 403.
pub struct AuthAdmin(pub Sesion);

impl<S: Send + Sync> FromRequestParts<S> for AuthAdmin {
    type Rejection = ErrorApi;

    async fn from_request_parts(parts: &mut Parts, _: &S) -> Result<Self, ErrorApi> {
        sesion_con_rol(&parts.extensions, Rol::Admin).map(Self)
    }
}

/// Sesión de un alumno. Sin sesión: 401; con sesión de administrador: 403.
pub struct AuthEstudiante(pub Sesion);

impl<S: Send + Sync> FromRequestParts<S> for AuthEstudiante {
    type Rejection = ErrorApi;

    async fn from_request_parts(parts: &mut Parts, _: &S) -> Result<Self, ErrorApi> {
        sesion_con_rol(&parts.extensions, Rol::Estudiante).map(Self)
    }
}
