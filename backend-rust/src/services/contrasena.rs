//! Contraseñas con BCrypt, compatibles con los hashes que ya hay en la base (creados por BCrypt.Net).
//! BCrypt es lento a propósito, por eso corre en un hilo aparte y no frena a los demás pedidos.

use std::sync::OnceLock;

use bcrypt::{Version, hash_with_result};

use crate::errors::ErrorApi;

/// Mismo costo que usa BCrypt.Net por defecto.
const COSTO: u32 = 11;

/// Hash de relleno: cuando el usuario no existe se verifica contra éste, así el tiempo de respuesta
/// no delata qué nombres de usuario están registrados.
fn hash_de_relleno() -> &'static str {
    static HASH: OnceLock<String> = OnceLock::new();
    HASH.get_or_init(|| bcrypt::hash("relleno-sin-usuario", COSTO).unwrap_or_default())
}

/// Hash `$2a$` (el mismo formato que genera BCrypt.Net), para que la API de C# también lo pueda verificar.
pub async fn hashear(clave: String) -> Result<String, ErrorApi> {
    tokio::task::spawn_blocking(move || {
        hash_with_result(clave, COSTO).map(|h| h.format_for_version(Version::TwoA))
    })
    .await
    .map_err(|e| ErrorApi::Interno(format!("fallo al hashear: {e}")))?
    .map_err(|_| ErrorApi::Solicitud("La contraseña no es válida".into()))
}

/// `true` si la contraseña corresponde al hash. Si no hay hash (usuario inexistente), verifica contra
/// el de relleno y devuelve siempre `false`.
pub async fn verificar(clave: String, hash: Option<String>) -> Result<bool, ErrorApi> {
    tokio::task::spawn_blocking(move || match hash {
        Some(hash) => bcrypt::verify(clave, &hash).unwrap_or(false),
        None => {
            let _ = bcrypt::verify(clave, hash_de_relleno());
            false
        }
    })
    .await
    .map_err(|e| ErrorApi::Interno(format!("fallo al verificar: {e}")))
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[tokio::test]
    async fn hashea_en_formato_2a_y_verifica() {
        let hash = hashear("clave-de-prueba".into()).await.unwrap();
        assert!(hash.starts_with("$2a$11$"), "{hash}");
        assert!(
            verificar("clave-de-prueba".into(), Some(hash.clone()))
                .await
                .unwrap()
        );
        assert!(!verificar("otra".into(), Some(hash)).await.unwrap());
    }

    #[tokio::test]
    async fn sin_usuario_nunca_verifica() {
        assert!(!verificar("lo-que-sea".into(), None).await.unwrap());
    }

    #[tokio::test]
    async fn hash_con_formato_invalido_no_verifica() {
        assert!(
            !verificar("x".into(), Some("no-es-un-hash".into()))
                .await
                .unwrap()
        );
    }
}
