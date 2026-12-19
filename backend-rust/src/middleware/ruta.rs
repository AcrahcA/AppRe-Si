//! Reglas que en ASP.NET resuelve el ruteo, antes de la autenticación (por eso responden igual con o
//! sin sesión, y sin cuerpo):
//! - una ruta con `{id:int}` no existe si el id no es un número entero: 404;
//! - una acción que recibe un archivo (`IFormFile`) sólo acepta `multipart/form-data`: con otro
//!   Content-Type responde 415 (`[ApiController]` le infiere `[Consumes]`). Sin Content-Type sí pasa (y
//!   después falta el archivo).

use axum::extract::rejection::RawPathParamsRejection;
use axum::extract::{RawPathParams, Request};
use axum::http::StatusCode;
use axum::http::header::CONTENT_TYPE;
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

use crate::utils::formulario::es_formulario_multipart;

/// El `{id:int}` de las rutas de C#. Va como capa de la ruta entera (también antes del 405).
pub async fn id_entero(
    parametros: Result<RawPathParams, RawPathParamsRejection>,
    req: Request,
    next: Next,
) -> Response {
    let valido = parametros.is_ok_and(|p| {
        p.iter()
            .all(|(nombre, valor)| nombre != "id" || entero_como_dotnet(valor).is_some())
    });
    if !valido {
        return StatusCode::NOT_FOUND.into_response();
    }
    next.run(req).await
}

/// El `[Consumes("multipart/form-data")]` de una acción con `IFormFile`.
pub async fn solo_formulario(req: Request, next: Next) -> Response {
    let aceptado = req
        .headers()
        .get(CONTENT_TYPE)
        .is_none_or(|valor| valor.to_str().is_ok_and(es_formulario_multipart));
    if !aceptado {
        return StatusCode::UNSUPPORTED_MEDIA_TYPE.into_response();
    }
    next.run(req).await
}

/// Como `int.TryParse` con `NumberStyles.Integer`: admite espacios alrededor y un signo.
pub fn entero_como_dotnet(texto: &str) -> Option<i32> {
    texto
        .trim_matches(|c| matches!(c, '\t'..='\r' | ' '))
        .parse()
        .ok()
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn el_id_de_la_ruta_se_lee_como_en_dotnet() {
        assert_eq!(entero_como_dotnet("42"), Some(42));
        assert_eq!(entero_como_dotnet("+7"), Some(7));
        assert_eq!(entero_como_dotnet("-3"), Some(-3));
        assert_eq!(entero_como_dotnet(" 5 "), Some(5));
        assert_eq!(entero_como_dotnet("007"), Some(7));
        assert_eq!(entero_como_dotnet("abc"), None);
        assert_eq!(entero_como_dotnet("1.5"), None);
        assert_eq!(entero_como_dotnet("99999999999"), None);
        assert_eq!(entero_como_dotnet(""), None);
    }
}
