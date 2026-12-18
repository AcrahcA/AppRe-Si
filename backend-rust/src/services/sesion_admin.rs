//! Sesión del panel de administración con una cookie segura (igual que `SesionAdmin.cs`):
//! HttpOnly (el JavaScript no la lee), `Secure` + prefijo `__Host-` por HTTPS, `SameSite=Strict`,
//! 8 horas de duración. Los pedidos que modifican datos con esta cookie además deben traer la
//! cabecera anti-CSRF (ver `middleware::csrf`).

use axum::http::header::{AUTHORIZATION, COOKIE};
use axum::http::{HeaderMap, Method};

pub const COOKIE_SEGURA: &str = "__Host-resi_admin";
/// Sólo en desarrollo, por http://localhost.
pub const COOKIE_LOCAL: &str = "resi_admin";
pub const CABECERA_CSRF: &str = "x-resi-csrf";
pub const HORAS: i64 = 8;

/// ¿El pedido llegó por HTTPS? Detrás del proxy de Render lo dice `X-Forwarded-Proto`
/// (se toma sólo el último valor, el que agregó el proxy).
pub fn es_https(cabeceras: &HeaderMap) -> bool {
    ultimo_valor(cabeceras, "x-forwarded-proto").is_some_and(|v| v.eq_ignore_ascii_case("https"))
}

/// El último elemento de una cabecera que puede repetirse o venir separada por comas.
pub fn ultimo_valor(cabeceras: &HeaderMap, nombre: &str) -> Option<String> {
    cabeceras
        .get_all(nombre)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(','))
        .map(str::trim)
        .rfind(|v| !v.is_empty())
        .map(str::to_string)
}

/// `Set-Cookie` que abre la sesión del panel.
pub fn cookie_abrir(https: bool, token: &str) -> String {
    let nombre = if https { COOKIE_SEGURA } else { COOKIE_LOCAL };
    let seguro = if https { "; secure" } else { "" };
    format!(
        "{nombre}={token}; max-age={}; path=/{seguro}; samesite=strict; httponly",
        HORAS * 3600
    )
}

/// Los dos `Set-Cookie` que borran la sesión (la cookie segura y la local).
pub fn cookies_cerrar() -> [String; 2] {
    let vencida = "expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    [
        format!("{COOKIE_SEGURA}=; {vencida}; secure; samesite=strict; httponly"),
        format!("{COOKIE_LOCAL}=; {vencida}; samesite=strict; httponly"),
    ]
}

/// Token de la cookie, si el pedido no trae su propio `Authorization`.
pub fn token_de_cookie(cabeceras: &HeaderMap) -> Option<String> {
    if cabeceras.contains_key(AUTHORIZATION) {
        return None;
    }
    let cookies: Vec<(&str, &str)> = cabeceras
        .get_all(COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .filter_map(|par| par.trim().split_once('='))
        .collect();
    let buscar = |nombre: &str| {
        cookies
            .iter()
            .find(|(n, v)| *n == nombre && !v.is_empty())
            .map(|(_, v)| v.to_string())
    };
    buscar(COOKIE_SEGURA).or_else(|| buscar(COOKIE_LOCAL))
}

/// Token del encabezado `Authorization: Bearer …`.
pub fn token_bearer(cabeceras: &HeaderMap) -> Option<String> {
    let valor = cabeceras.get(AUTHORIZATION)?.to_str().ok()?;
    let (esquema, token) = valor.split_once(' ')?;
    esquema
        .eq_ignore_ascii_case("bearer")
        .then(|| token.trim().to_string())
        .filter(|t| !t.is_empty())
}

/// ¿Este método modifica datos? (GET, HEAD y OPTIONS no.)
pub fn modifica(metodo: &Method) -> bool {
    !matches!(*metodo, Method::GET | Method::HEAD | Method::OPTIONS)
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use axum::http::HeaderValue;

    fn cabeceras(pares: &[(&'static str, &str)]) -> HeaderMap {
        let mut h = HeaderMap::new();
        for (n, v) in pares {
            h.append(*n, HeaderValue::from_str(v).unwrap());
        }
        h
    }

    #[test]
    fn https_se_deduce_del_proxy() {
        assert!(!es_https(&cabeceras(&[])));
        assert!(es_https(&cabeceras(&[("x-forwarded-proto", "https")])));
        assert!(!es_https(&cabeceras(&[("x-forwarded-proto", "http")])));
        // lo que falsifique el cliente queda a la izquierda; vale el último
        assert!(!es_https(&cabeceras(&[(
            "x-forwarded-proto",
            "https, http"
        )])));
    }

    #[test]
    fn cookie_local_y_segura() {
        let local = cookie_abrir(false, "abc");
        assert_eq!(
            local,
            "resi_admin=abc; max-age=28800; path=/; samesite=strict; httponly"
        );
        let segura = cookie_abrir(true, "abc");
        assert_eq!(
            segura,
            "__Host-resi_admin=abc; max-age=28800; path=/; secure; samesite=strict; httponly"
        );
    }

    #[test]
    fn borrar_cubre_las_dos_cookies() {
        let [a, b] = cookies_cerrar();
        assert!(a.starts_with("__Host-resi_admin=;") && a.contains("secure"));
        assert!(b.starts_with("resi_admin=;") && !b.contains("secure"));
    }

    #[test]
    fn token_de_cookie_prefiere_la_segura_y_cede_ante_authorization() {
        let h = cabeceras(&[(
            "cookie",
            "otra=1; resi_admin=local; __Host-resi_admin=segura",
        )]);
        assert_eq!(token_de_cookie(&h).as_deref(), Some("segura"));
        let h = cabeceras(&[("cookie", "resi_admin=local")]);
        assert_eq!(token_de_cookie(&h).as_deref(), Some("local"));
        let h = cabeceras(&[
            ("cookie", "resi_admin=local"),
            ("authorization", "Bearer x"),
        ]);
        assert_eq!(token_de_cookie(&h), None);
        assert_eq!(token_de_cookie(&cabeceras(&[])), None);
    }

    #[test]
    fn bearer() {
        let h = cabeceras(&[("authorization", "Bearer abc.def")]);
        assert_eq!(token_bearer(&h).as_deref(), Some("abc.def"));
        let h = cabeceras(&[("authorization", "Basic abc")]);
        assert_eq!(token_bearer(&h), None);
    }
}
