//! Lectura y validación del cuerpo JSON de los pedidos, con los mismos errores que ASP.NET.

use std::collections::BTreeMap;

use axum::Json;
use axum::extract::rejection::JsonRejection;
use axum::extract::{FromRequest, Request};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer};
use validator::Validate;

use crate::errors::ErrorApi;

/// Cuerpo JSON ya leído y validado. Si el JSON está mal formado o falta el Content-Type, responde
/// como ASP.NET (400 con `errors`, o 415).
pub struct JsonSolicitud<T>(pub T);

impl<S, T> FromRequest<S> for JsonSolicitud<T>
where
    S: Send + Sync,
    T: DeserializeOwned + Validate,
{
    type Rejection = ErrorApi;

    async fn from_request(req: Request, estado: &S) -> Result<Self, ErrorApi> {
        match Json::<T>::from_request(req, estado).await {
            Ok(Json(valor)) => {
                valor.validate()?;
                Ok(Self(valor))
            }
            Err(JsonRejection::MissingJsonContentType(_)) => Err(ErrorApi::TipoNoSoportado),
            Err(_) => Err(ErrorApi::Validacion(BTreeMap::from([(
                "$".to_string(),
                vec!["El cuerpo del pedido no es un JSON válido.".to_string()],
            )]))),
        }
    }
}

/// Un texto que falta o es `null` se lee como vacío: la validación lo marca como obligatorio,
/// igual que hace ASP.NET con `[Required]`.
pub fn texto_o_vacio<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    Ok(Option::<String>::deserialize(d)?.unwrap_or_default())
}
