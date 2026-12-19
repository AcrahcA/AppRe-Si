//! El sitio web completo, servido por la misma API (`SitioWeb.cs` de C#), si está compilado en la carpeta
//! `WWWROOT_PATH` (con su `index.html`):
//!   `/` → página de inicio · `/admin` → panel del administrador · `/app` → la app instalable (PWA).
//! Así todo vive en la misma dirección: la app se instala desde ahí y el panel usa la cookie de sesión del
//! mismo sitio. Además, las fotos subidas (`/uploads/...`), que se sirven siempre.
//!
//! Como en ASP.NET, los archivos se sirven **antes** que todo lo demás (sin las cabeceras de seguridad
//! generales, sin CORS y sin límites): los del sitio con sus propias cabeceras de seguridad y de caché, las
//! fotos sin ninguna. La navegación de las aplicaciones de una sola página (`MapFallback`) sí pasa por todo.

use std::path::Path;

use axum::body::Body;
use axum::extract::{Request, State};
use axum::http::header::{
    CACHE_CONTROL, CONTENT_DISPOSITION, CONTENT_TYPE, X_CONTENT_TYPE_OPTIONS,
};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, Uri};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

use crate::errors::JsonSinCharset;
use crate::estado::EstadoApp;
use crate::middleware::archivos;
use crate::services::sesion_admin::es_https;
use crate::utils::ruta_web::{decodificada, empieza_con, parece_archivo, tiene_extension};
use crate::utils::tipos_mime;

/// La CSP de las páginas del sitio (la de la PWA va en su propio `index.html`).
pub const CSP_SITIO: &str = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; \
img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-src 'none'; object-src 'none'; \
base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests";

const PERMISOS: &str = "camera=(self), microphone=(), geolocation=(), payment=(), usb=()";

/// La ruta del pedido como `Request.Path` de ASP.NET (decodificada y sin `.` ni `..`).
pub fn ruta_de(uri: &Uri) -> String {
    let cruda = uri.path();
    decodificada(cruda).unwrap_or_else(|| cruda.to_string())
}

fn es_get_o_head(metodo: &Method) -> bool {
    metodo == Method::GET || metodo == Method::HEAD
}

/// Rutas que no son del sitio: las de la API, las fotos y Swagger (`EsDeLaApi` de C#).
fn es_de_la_api(ruta: &str) -> bool {
    ["/api", "/uploads", "/swagger"]
        .iter()
        .any(|p| empieza_con(ruta, p))
}

/// Cabeceras de seguridad y caché para una ruta del sitio (`AplicarCabeceras` de C#, igual que
/// `admin/scripts/cabeceras.mjs`). Las comparaciones distinguen mayúsculas, como en C#.
pub fn aplicar_cabeceras(h: &mut HeaderMap, ruta: &str, https: bool) {
    let mut poner = |nombre: &'static str, valor: &'static str| {
        h.insert(nombre, HeaderValue::from_static(valor));
    };
    poner("x-content-type-options", "nosniff");
    poner("referrer-policy", "strict-origin-when-cross-origin");
    poner("cross-origin-opener-policy", "same-origin");
    poner("permissions-policy", PERMISOS);
    if https {
        poner(
            "strict-transport-security",
            "max-age=63072000; includeSubDomains",
        );
    }
    if ruta.starts_with("/app") {
        // la CSP completa de la PWA va en su index.html; acá: que ningún otro sitio la meta en un iframe
        poner("x-frame-options", "SAMEORIGIN");
        poner("content-security-policy", "frame-ancestors 'self'");
    } else {
        poner("x-frame-options", "DENY");
        poner("content-security-policy", CSP_SITIO);
    }
    if ruta.starts_with("/admin") {
        poner("x-robots-tag", "noindex, nofollow");
    }
    // el service worker vive en /app pero cubre todo el sitio: así la app se instala desde la página de inicio
    if ruta == "/app/sw.js" {
        poner("service-worker-allowed", "/");
    }
    let cache = if ruta.starts_with("/assets/") || ruta.starts_with("/app/_expo/static/") {
        "public, max-age=31536000, immutable"
    } else if !tiene_extension(ruta)
        || [".html", ".js", ".webmanifest", ".css"]
            .iter()
            .any(|e| ruta.ends_with(e))
    {
        "no-cache"
    } else {
        "public, max-age=86400"
    };
    poner("cache-control", cache);
}

/// Rutas que en ASP.NET son endpoints (con prioridad sobre los archivos estáticos).
fn es_endpoint(metodo: &Method, ruta: &str) -> bool {
    metodo == Method::GET
        && (ruta.eq_ignore_ascii_case("/instalar/ReSi.mobileconfig")
            || ruta.eq_ignore_ascii_case("/.well-known/assetlinks.json"))
}

/// Archivos del sitio (`SitioWeb.UsarArchivos`). Sólo se instala si hay sitio. Una ruta que no parece un
/// archivo es de la navegación (`MapFallback`), que en ASP.NET gana a los archivos estáticos.
pub async fn archivos_del_sitio(
    State(app): State<EstadoApp>,
    req: Request,
    next: Next,
) -> Response {
    let Some(raiz) = app.sitio.as_deref() else {
        return next.run(req).await;
    };
    if !es_get_o_head(req.method()) {
        return next.run(req).await;
    }
    let ruta = ruta_de(req.uri());
    if !parece_archivo(&ruta) || es_endpoint(req.method(), &ruta) {
        return next.run(req).await;
    }
    let Some(tipo) = tipos_mime::del_sitio(&ruta) else {
        return next.run(req).await;
    };
    let Some(archivo) = archivos::buscar(raiz, &ruta).await else {
        return next.run(req).await;
    };
    let https = es_https(req.headers());
    let preparar = |h: &mut HeaderMap| {
        aplicar_cabeceras(h, &ruta, https);
        // el APK de Android se descarga como archivo (aparece "Descargando…" en el celular)
        if ruta.ends_with(".apk") {
            h.insert(
                CONTENT_DISPOSITION,
                HeaderValue::from_static("attachment; filename=\"ReSi.apk\""),
            );
            h.insert(CACHE_CONTROL, HeaderValue::from_static("no-cache"));
        }
    };
    match archivos::responder(&archivo, tipo, req.method(), req.headers(), preparar).await {
        Some(respuesta) => respuesta,
        None => next.run(req).await,
    }
}

/// Fotos subidas (`/uploads/...`, el segundo `UseStaticFiles` de C#): sin cabeceras propias y con la tabla
/// de tipos de .NET tal cual. Con el sitio, una ruta que no parece un archivo es de la navegación.
pub async fn archivos_subidos(State(app): State<EstadoApp>, req: Request, next: Next) -> Response {
    if !es_get_o_head(req.method()) {
        return next.run(req).await;
    }
    let ruta = ruta_de(req.uri());
    if !empieza_con(&ruta, "/uploads") || (app.sitio.is_some() && !parece_archivo(&ruta)) {
        return next.run(req).await;
    }
    let subruta = &ruta["/uploads".len()..];
    let Some(tipo) = tipos_mime::por_defecto(subruta) else {
        return next.run(req).await;
    };
    let Some(archivo) = archivos::buscar(&app.config.uploads, subruta).await else {
        return next.run(req).await;
    };
    match archivos::responder(&archivo, tipo, req.method(), req.headers(), |_| {}).await {
        Some(respuesta) => respuesta,
        None => next.run(req).await,
    }
}

/// Navegación dentro del sitio (`MapFallback` de C#, sin límite de frecuencia): `/app/…` → `app/index.html`,
/// el resto → `index.html`. Las rutas de la API, otros métodos y las que no tienen página dan 404.
/// Sólo llegan acá las rutas que no parecen un archivo (la restricción `nonfile` de esa ruta), así que
/// el `Path.HasExtension` de C# nunca es verdadero.
pub async fn navegar(raiz: &Path, metodo: &Method, cabeceras: &HeaderMap, ruta: &str) -> Response {
    if es_de_la_api(ruta) || !es_get_o_head(metodo) {
        return StatusCode::NOT_FOUND.into_response();
    }
    let pagina = if empieza_con(ruta, "/app") {
        "app/index.html"
    } else {
        "index.html"
    };
    let Ok(contenido) = tokio::fs::read(raiz.join(pagina)).await else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let mut respuesta = Response::new(Body::from(contenido));
    let h = respuesta.headers_mut();
    aplicar_cabeceras(h, ruta, es_https(cabeceras));
    h.insert(
        CONTENT_TYPE,
        HeaderValue::from_static("text/html; charset=utf-8"),
    );
    respuesta
}

/// Verificación de la app de Android (Digital Asset Links): con esto Android confía en que la app
/// `com.resi.web` es de este sitio y la abre a pantalla completa. Sin límite de frecuencia.
pub async fn assetlinks(State(app): State<EstadoApp>) -> Response {
    let Some(raiz) = app.sitio.as_deref() else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let Ok(contenido) = tokio::fs::read(raiz.join("well-known/assetlinks.json")).await else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let mut respuesta = Response::new(Body::from(contenido));
    let h = respuesta.headers_mut();
    h.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    h.insert(
        CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=3600"),
    );
    h.insert(X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    respuesta.extensions_mut().insert(JsonSinCharset);
    respuesta
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn cabeceras(ruta: &str, https: bool) -> HeaderMap {
        let mut h = HeaderMap::new();
        aplicar_cabeceras(&mut h, ruta, https);
        h
    }

    #[test]
    fn cabeceras_de_cada_parte_del_sitio() {
        let inicio = cabeceras("/", false);
        assert_eq!(inicio["x-frame-options"], "DENY");
        assert_eq!(inicio["content-security-policy"], CSP_SITIO);
        assert_eq!(inicio["cache-control"], "no-cache");
        assert!(inicio.get("strict-transport-security").is_none());
        assert!(inicio.get("x-robots-tag").is_none());

        let app = cabeceras("/application", true);
        assert_eq!(app["x-frame-options"], "SAMEORIGIN");
        assert_eq!(app["content-security-policy"], "frame-ancestors 'self'");
        assert_eq!(
            app["strict-transport-security"],
            "max-age=63072000; includeSubDomains"
        );
        // distingue mayúsculas, como el StartsWith ordinal de C#
        assert_eq!(cabeceras("/APP/x", false)["x-frame-options"], "DENY");

        assert_eq!(
            cabeceras("/administrar", false)["x-robots-tag"],
            "noindex, nofollow"
        );
        assert_eq!(
            cabeceras("/app/sw.js", false)["service-worker-allowed"],
            "/"
        );
        assert!(
            cabeceras("/app/sw.jsx", false)
                .get("service-worker-allowed")
                .is_none()
        );
    }

    #[test]
    fn cache_de_cada_archivo() {
        let cache = |ruta: &str| cabeceras(ruta, false)["cache-control"].clone();
        assert_eq!(
            cache("/assets/index-abc.js"),
            "public, max-age=31536000, immutable"
        );
        assert_eq!(
            cache("/app/_expo/static/js/web/a.js"),
            "public, max-age=31536000, immutable"
        );
        assert_eq!(cache("/app/sw.js"), "no-cache");
        assert_eq!(cache("/tema.js"), "no-cache");
        assert_eq!(cache("/app/manifest.webmanifest"), "no-cache");
        assert_eq!(cache("/index.html"), "no-cache");
        assert_eq!(cache("/admin"), "no-cache");
        assert_eq!(cache("/robots.txt"), "public, max-age=86400");
        assert_eq!(cache("/logo.svg"), "public, max-age=86400");
    }

    #[test]
    fn rutas_de_la_api() {
        assert!(es_de_la_api("/api"));
        assert!(es_de_la_api("/API/me"));
        assert!(es_de_la_api("/uploads/x"));
        assert!(es_de_la_api("/swagger"));
        assert!(!es_de_la_api("/swaggerx"));
        assert!(!es_de_la_api("/apis"));
        assert!(!es_de_la_api("/"));
    }
}
