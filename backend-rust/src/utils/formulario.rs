//! Lectura de un archivo subido en un formulario `multipart/form-data`, con las reglas del model binding
//! de ASP.NET para un parámetro `IFormFile`:
//! - el campo se busca sin importar mayúsculas y sólo cuentan las partes con nombre de archivo;
//! - si hay varias, vale la primera;
//! - el formulario se lee entero (así se detecta un cuerpo demasiado grande aunque el archivo venga antes);
//! - si no se puede leer (sin `boundary`, cortado o más grande que el límite), MVC lo anota como error de
//!   validación con clave vacía: 400 `{"errors": {"": ["Failed to read the request form. ..."]}}`, con el
//!   mensaje de .NET.

use std::collections::BTreeMap;

use axum::body::Bytes;
use axum::extract::multipart::MultipartError;
use axum::extract::{FromRequest, Multipart, Request};
use axum::http::StatusCode;
use axum::http::header::{CONTENT_LENGTH, CONTENT_TYPE};

use crate::errors::ErrorApi;

/// Mensaje de `MultipartReader` de .NET cuando falta el `boundary` del Content-Type.
const SIN_BOUNDARY: &str = "Missing content-type boundary.";
/// Mensaje de `MultipartReader` de .NET cuando el cuerpo se termina antes de cerrar el formulario (con el
/// espacio final, como en .NET).
const CORTADO: &str =
    "Unexpected end of Stream, the content may have already been read by another component. ";

/// Un archivo recibido en el formulario.
#[derive(Debug, Clone)]
pub struct ArchivoSubido {
    /// El nombre que mandó el cliente (sólo informativo: no se usa para guardarlo).
    pub nombre_archivo: String,
    pub contenido: Bytes,
}

/// ¿El Content-Type es `multipart/form-data` (con o sin parámetros)?
pub fn es_formulario_multipart(content_type: &str) -> bool {
    content_type
        .split(';')
        .next()
        .is_some_and(|tipo| tipo.trim().eq_ignore_ascii_case("multipart/form-data"))
}

/// Lee el formulario del pedido y devuelve el archivo del campo `campo`, si vino.
/// - Sin Content-Type no hay formulario (ASP.NET no lo lee): `Ok(None)`. Otro Content-Type ya lo rechazó
///   la ruta (`middleware::ruta::solo_formulario`, 415).
/// - `limite` es el tamaño máximo del pedido (`[RequestSizeLimit]`): como Kestrel, si el Content-Length ya
///   lo pasa no se lee nada.
pub async fn archivo<S: Send + Sync>(
    req: Request,
    estado: &S,
    campo: &str,
    limite: usize,
) -> Result<Option<ArchivoSubido>, ErrorApi> {
    if !req.headers().contains_key(CONTENT_TYPE) {
        return Ok(None);
    }
    let declarado = req
        .headers()
        .get(CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.trim().parse::<u64>().ok());
    if declarado.is_some_and(|largo| largo > limite as u64) {
        return Err(muy_grande(limite));
    }
    let mut formulario = Multipart::from_request(req, estado)
        .await
        .map_err(|_| no_se_pudo_leer(SIN_BOUNDARY))?;

    let mut encontrado = None;
    let error = |e: MultipartError| {
        if e.status() == StatusCode::PAYLOAD_TOO_LARGE {
            muy_grande(limite)
        } else {
            no_se_pudo_leer(CORTADO)
        }
    };
    while let Some(parte) = formulario.next_field().await.map_err(error)? {
        let nombre_archivo = parte.file_name().unwrap_or_default().to_string();
        let es_el_buscado = encontrado.is_none()
            && !nombre_archivo.is_empty()
            && parte.name().is_some_and(|n| n.eq_ignore_ascii_case(campo));
        let contenido = parte.bytes().await.map_err(error)?;
        if es_el_buscado {
            encontrado = Some(ArchivoSubido {
                nombre_archivo,
                contenido,
            });
        }
    }
    Ok(encontrado)
}

/// El cuerpo pasa el límite: Kestrel corta la lectura con este mensaje (y MVC lo convierte en un 400).
fn muy_grande(limite: usize) -> ErrorApi {
    no_se_pudo_leer(&format!(
        "Request body too large. The max request body size is {limite} bytes."
    ))
}

/// Error de validación de MVC cuando no puede leer el formulario.
fn no_se_pudo_leer(detalle: &str) -> ErrorApi {
    ErrorApi::Validacion(BTreeMap::from([(
        String::new(),
        vec![format!("Failed to read the request form. {detalle}")],
    )]))
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn reconoce_el_content_type_del_formulario() {
        assert!(es_formulario_multipart("multipart/form-data; boundary=abc"));
        assert!(es_formulario_multipart("Multipart/Form-Data"));
        assert!(!es_formulario_multipart("multipart/mixed; boundary=abc"));
        assert!(!es_formulario_multipart("application/json"));
        assert!(!es_formulario_multipart(""));
    }
}
