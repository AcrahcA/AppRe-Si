//! Notificaciones push con el servicio de Expo (`PushService.cs`). El envío corre en segundo plano y
//! nunca cambia la respuesta del pedido que lo origina (en C# es `_ = push.EnviarAsync(...)`); si Expo
//! falla, sólo queda una advertencia en el registro (sin los tokens).

use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;

/// Dirección del servicio de Expo (fija, como en C#).
pub const URL_EXPO: &str = "https://exp.host/--/api/v2/push/send";

/// Mismo tiempo máximo que el `HttpClient` de .NET por defecto.
const TIEMPO_MAXIMO: Duration = Duration::from_secs(100);

pub struct Push {
    http: Option<reqwest::Client>,
    url: String,
    /// `EXPO_ACCESS_TOKEN`: si está, va como `Authorization: Bearer`.
    token_de_acceso: Option<String>,
}

/// Una notificación, con los nombres que espera Expo.
#[derive(Debug, Serialize)]
struct Mensaje<'a> {
    to: &'a str,
    title: &'a str,
    body: &'a str,
    sound: &'static str,
    data: Datos,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
struct Datos {
    grupo_id: i32,
}

impl Push {
    pub fn new(token_de_acceso: Option<String>) -> Self {
        Self::con_url(URL_EXPO, token_de_acceso)
    }

    /// Para las pruebas: otro servidor en lugar del de Expo.
    pub fn con_url(url: &str, token_de_acceso: Option<String>) -> Self {
        // Mismo proveedor criptográfico que el cliente de visión (ver `services::vision`).
        #[allow(deprecated)]
        let _ = rustls::crypto::ring::default_provider().install_default();
        let http = reqwest::Client::builder()
            .timeout(TIEMPO_MAXIMO)
            .build()
            .inspect_err(|e| tracing::error!(error = %e, "no se pudo preparar el cliente de notificaciones push"))
            .ok();
        Self {
            http,
            url: url.to_string(),
            token_de_acceso: token_de_acceso.filter(|t| !t.is_empty()),
        }
    }

    /// Manda la notificación a los tokens de Expo de la lista, en segundo plano. Los tokens que no son
    /// de Expo (`ExponentPushToken…` / `ExpoPushToken…`) se ignoran; si no queda ninguno, no se manda nada.
    pub fn enviar(
        self: &Arc<Self>,
        tokens: Vec<String>,
        titulo: String,
        cuerpo: String,
        grupo_id: i32,
    ) {
        let tokens: Vec<String> = tokens.into_iter().filter(|t| es_token_de_expo(t)).collect();
        if tokens.is_empty() {
            return;
        }
        let push = Arc::clone(self);
        tokio::spawn(async move { push.enviar_ahora(&tokens, &titulo, &cuerpo, grupo_id).await });
    }

    async fn enviar_ahora(&self, tokens: &[String], titulo: &str, cuerpo: &str, grupo_id: i32) {
        let Some(http) = &self.http else {
            return;
        };
        let mensajes: Vec<Mensaje> = tokens
            .iter()
            .map(|to| Mensaje {
                to,
                title: titulo,
                body: cuerpo,
                sound: "default",
                data: Datos { grupo_id },
            })
            .collect();
        let mut pedido = http.post(&self.url).json(&mensajes);
        if let Some(token) = &self.token_de_acceso {
            pedido = pedido.bearer_auth(token);
        }
        match pedido.send().await {
            Ok(respuesta) if !respuesta.status().is_success() => {
                tracing::warn!(estado = %respuesta.status(), "Expo push respondió con error");
            }
            Ok(_) => {}
            Err(e) => {
                tracing::warn!(error = %e.without_url(), "no se pudo enviar la notificación push");
            }
        }
    }
}

fn es_token_de_expo(token: &str) -> bool {
    token.starts_with("ExponentPushToken") || token.starts_with("ExpoPushToken")
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn solo_tokens_de_expo() {
        assert!(es_token_de_expo("ExponentPushToken[abc]"));
        assert!(es_token_de_expo("ExpoPushToken[abc]"));
        assert!(!es_token_de_expo("exponentpushtoken[abc]"));
        assert!(!es_token_de_expo("otro"));
    }

    #[test]
    fn el_mensaje_va_con_los_nombres_de_expo() {
        let m = Mensaje {
            to: "ExponentPushToken[a]",
            title: "Re Sí!",
            body: "Te sumaron al grupo X",
            sound: "default",
            data: Datos { grupo_id: 7 },
        };
        assert_eq!(
            serde_json::to_string(&[m]).unwrap(),
            r#"[{"to":"ExponentPushToken[a]","title":"Re Sí!","body":"Te sumaron al grupo X","sound":"default","data":{"grupoId":7}}]"#
        );
    }
}
