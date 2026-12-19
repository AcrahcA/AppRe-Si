//! Instalación de la app en iPhone / iPad sin pasar por "Compartir → Agregar a inicio" (`InstalarController`
//! de C#): un perfil de configuración de Apple (`.mobileconfig`) con un "Web Clip". Al instalarlo, iOS pone el
//! ícono de ReSí! en la pantalla de inicio y la app abre a pantalla completa. El perfil SÓLO trae ese acceso
//! directo (ningún permiso, VPN, certificado ni control del equipo) y se borra desde Ajustes.

use axum::extract::{Request, State};
use axum::http::header::{CACHE_CONTROL, CONTENT_DISPOSITION, CONTENT_TYPE, HOST};
use axum::http::{HeaderMap, HeaderValue};
use axum::response::{IntoResponse, Response};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;

use crate::estado::EstadoApp;
use crate::services::sesion_admin::ultimo_valor;

/// Perfil de iOS con el acceso directo a la app (`/app/?origen=ios` en la misma dirección del pedido).
#[utoipa::path(
    get,
    path = "/instalar/ReSi.mobileconfig",
    tag = "Instalar",
    responses((status = 200, description = "Perfil de configuración de Apple", content_type = "application/x-apple-aspen-config"))
)]
pub async fn perfil_ios(State(app): State<EstadoApp>, req: Request) -> Response {
    // La dirección sale del propio pedido: en Render es https://appre-si.onrender.com
    let url = format!(
        "{}://{}/app/?origen=ios",
        esquema(req.headers()),
        host(&req)
    );
    let icono = tokio::fs::read(app.config.sitio.join("app/iconos/apple-touch-icon.png"))
        .await
        .ok()
        .map(|png| STANDARD.encode(png));
    let mut respuesta = perfil(&url, icono.as_deref()).into_bytes().into_response();
    let h = respuesta.headers_mut();
    h.insert(
        CONTENT_TYPE,
        HeaderValue::from_static("application/x-apple-aspen-config"),
    );
    h.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
    h.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    h.insert(
        CONTENT_DISPOSITION,
        HeaderValue::from_static(
            "attachment; filename=ReSi.mobileconfig; filename*=UTF-8''ReSi.mobileconfig",
        ),
    );
    respuesta
}

/// `Request.Scheme` después de `UseForwardedHeaders`: el último `X-Forwarded-Proto` si es un esquema válido,
/// si no `http`.
fn esquema(cabeceras: &HeaderMap) -> String {
    ultimo_valor(cabeceras, "x-forwarded-proto")
        .filter(|v| {
            v.starts_with(|c: char| c.is_ascii_alphabetic())
                && v.chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'))
        })
        .unwrap_or_else(|| "http".into())
}

/// `Request.Host`: la cabecera `Host` (o la autoridad de la dirección, en HTTP/2).
fn host(req: &Request) -> String {
    req.headers()
        .get(HOST)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string)
        .or_else(|| req.uri().authority().map(|a| a.to_string()))
        .unwrap_or_default()
}

/// El perfil (formato plist de Apple), igual que `InstalarController.Perfil`.
pub fn perfil(url: &str, icono_base64: Option<&str>) -> String {
    let icono = icono_base64
        .map(|b| format!("\n\t\t\t<key>Icon</key>\n\t\t\t<data>{b}</data>"))
        .unwrap_or_default();
    [
        ANTES_DEL_ICONO,
        &icono,
        ANTES_DE_LA_URL,
        &escapar(url),
        DESPUES_DE_LA_URL,
    ]
    .concat()
}

/// `SecurityElement.Escape` de .NET.
fn escapar(texto: &str) -> String {
    let mut salida = String::with_capacity(texto.len());
    for c in texto.chars() {
        match c {
            '<' => salida.push_str("&lt;"),
            '>' => salida.push_str("&gt;"),
            '"' => salida.push_str("&quot;"),
            '\'' => salida.push_str("&apos;"),
            '&' => salida.push_str("&amp;"),
            otro => salida.push(otro),
        }
    }
    salida
}

// La plantilla de C# (con sus identificadores fijos: si se vuelve a instalar, reemplaza al anterior en lugar
// de duplicarlo). Los saltos de línea son `\n`, como el perfil que arma la API de C# compilada en Linux.
const ANTES_DEL_ICONO: &str = concat!(
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n",
    "<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n",
    "<plist version=\"1.0\">\n",
    "<dict>\n",
    "\t<key>PayloadContent</key>\n",
    "\t<array>\n",
    "\t\t<dict>\n",
    "\t\t\t<key>FullScreen</key>\n",
    "\t\t\t<true/>\n",
    "\t\t\t<key>IsRemovable</key>\n",
    "\t\t\t<true/>",
);

const ANTES_DE_LA_URL: &str = concat!(
    "\n",
    "\t\t\t<key>Label</key>\n",
    "\t\t\t<string>ReSí!</string>\n",
    "\t\t\t<key>Precomposed</key>\n",
    "\t\t\t<true/>\n",
    "\t\t\t<key>URL</key>\n",
    "\t\t\t<string>",
);

const DESPUES_DE_LA_URL: &str = concat!(
    "</string>\n",
    "\t\t\t<key>PayloadDisplayName</key>\n",
    "\t\t\t<string>App ReSí!</string>\n",
    "\t\t\t<key>PayloadDescription</key>\n",
    "\t\t\t<string>Agrega el ícono de la app ReSí! a la pantalla de inicio.</string>\n",
    "\t\t\t<key>PayloadIdentifier</key>\n",
    "\t\t\t<string>ar.resi.app.webclip</string>\n",
    "\t\t\t<key>PayloadType</key>\n",
    "\t\t\t<string>com.apple.webClip.managed</string>\n",
    "\t\t\t<key>PayloadUUID</key>\n",
    "\t\t\t<string>9C3D2F71-1A4B-4E8D-B6F2-7A0E5C9D4B22</string>\n",
    "\t\t\t<key>PayloadVersion</key>\n",
    "\t\t\t<integer>1</integer>\n",
    "\t\t</dict>\n",
    "\t</array>\n",
    "\t<key>PayloadDisplayName</key>\n",
    "\t<string>ReSí! · Separá residuos en tu escuela</string>\n",
    "\t<key>PayloadDescription</key>\n",
    "\t<string>Instala la app ReSí! en tu pantalla de inicio. Sólo agrega el ícono de la app: no cambia ninguna otra configuración del iPhone y la podés borrar cuando quieras.</string>\n",
    "\t<key>PayloadOrganization</key>\n",
    "\t<string>ReSí! · ET 20 y ET 37 · Escuelas Verdes</string>\n",
    "\t<key>PayloadIdentifier</key>\n",
    "\t<string>ar.resi.app.perfil</string>\n",
    "\t<key>PayloadRemovalDisallowed</key>\n",
    "\t<false/>\n",
    "\t<key>PayloadType</key>\n",
    "\t<string>Configuration</string>\n",
    "\t<key>PayloadUUID</key>\n",
    "\t<string>5B0E6A4E-8C1F-4F7A-9D2B-3E6C1A7F0B11</string>\n",
    "\t<key>PayloadVersion</key>\n",
    "\t<integer>1</integer>\n",
    "</dict>\n",
    "</plist>",
);

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn el_perfil_es_el_de_csharp() {
        let xml = perfil("https://appre-si.onrender.com/app/?origen=ios", None);
        assert!(xml.starts_with("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist"));
        assert!(xml.ends_with("\t<integer>1</integer>\n</dict>\n</plist>"));
        assert!(xml.contains(
            "\t\t\t<key>IsRemovable</key>\n\t\t\t<true/>\n\t\t\t<key>Label</key>\n\t\t\t<string>ReSí!</string>"
        ));
        assert!(xml.contains("<string>https://appre-si.onrender.com/app/?origen=ios</string>"));
        assert!(xml.contains("<string>ar.resi.app.webclip</string>"));
        assert!(xml.contains("<string>5B0E6A4E-8C1F-4F7A-9D2B-3E6C1A7F0B11</string>"));
        assert!(!xml.contains("\r"));

        let con_icono = perfil("http://x/app/?origen=ios", Some("QUJD"));
        assert!(con_icono.contains(
            "\t\t\t<true/>\n\t\t\t<key>Icon</key>\n\t\t\t<data>QUJD</data>\n\t\t\t<key>Label</key>"
        ));
    }

    #[test]
    fn la_direccion_va_escapada() {
        let xml = perfil("http://a<b>&\"'/app/?origen=ios", None);
        assert!(
            xml.contains("<string>http://a&lt;b&gt;&amp;&quot;&apos;/app/?origen=ios</string>")
        );
    }

    #[test]
    fn el_esquema_sale_del_proxy() {
        let mut h = HeaderMap::new();
        assert_eq!(esquema(&h), "http");
        h.insert("x-forwarded-proto", HeaderValue::from_static("http, https"));
        assert_eq!(esquema(&h), "https");
        h.insert("x-forwarded-proto", HeaderValue::from_static("ht tp"));
        assert_eq!(esquema(&h), "http");
    }
}
