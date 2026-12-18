//! Protección anti-CSRF del panel: un pedido que modifica datos usando la cookie de sesión debe traer
//! la cabecera `X-ReSi-Csrf: 1` (un formulario de otro sitio no puede agregar cabeceras).

use axum::extract::Request;
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

use crate::errors::ErrorApi;
use crate::services::sesion_admin::{CABECERA_CSRF, modifica, token_de_cookie};

pub async fn proteger(req: Request, next: Next) -> Response {
    let cabeceras = req.headers();
    let con_cookie = token_de_cookie(cabeceras).is_some();
    let con_cabecera = cabeceras
        .get(CABECERA_CSRF)
        .is_some_and(|v| v.as_bytes() == b"1");
    if modifica(req.method()) && con_cookie && !con_cabecera {
        return ErrorApi::Prohibido(
            "Pedido bloqueado por seguridad (falta la cabecera anti-CSRF).".into(),
        )
        .into_response();
    }
    next.run(req).await
}
