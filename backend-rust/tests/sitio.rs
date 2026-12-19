//! Pruebas del sitio web (archivos, navegación, cabeceras), de las fotos (`/uploads`), del perfil de iOS,
//! de Swagger y del ruteo con y sin sitio. Cada prueba arma su propia carpeta temporal con un sitio de juguete.

mod comun;

use std::path::{Path, PathBuf};

use axum::Router;
use axum::body::Body;
use axum::http::{Request, StatusCode};
use resi_api::{EstadoApp, crear_router};

use comun::{Respuesta, pedir, unico};

/// Una carpeta temporal que se borra al terminar la prueba.
struct Carpeta(PathBuf);

impl Carpeta {
    fn nueva(nombre: &str) -> Self {
        let ruta = std::env::temp_dir().join(unico(nombre));
        std::fs::create_dir_all(&ruta).unwrap();
        Carpeta(ruta)
    }

    fn escribir(&self, relativa: &str, contenido: &[u8]) {
        let ruta = self.0.join(relativa);
        std::fs::create_dir_all(ruta.parent().unwrap()).unwrap();
        std::fs::write(ruta, contenido).unwrap();
    }
}

impl Drop for Carpeta {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

const INICIO: &str = "<!doctype html><title>Inicio</title>";
const APP: &str = "<!doctype html><title>App</title>";
const ROBOTS: &str = "User-agent: *\nAllow: /\n";

/// Un sitio como el de `backend/ReSi.Api/wwwroot`, en chiquito.
fn sitio() -> Carpeta {
    let c = Carpeta::nueva("sitio");
    c.escribir("index.html", INICIO.as_bytes());
    c.escribir("app/index.html", APP.as_bytes());
    c.escribir("app/sw.js", b"self.addEventListener('fetch', () => {});");
    c.escribir("app/manifest.webmanifest", b"{}");
    c.escribir("app/iconos/apple-touch-icon.png", b"PNG!");
    c.escribir("assets/index-abc.js", b"console.log(1)");
    c.escribir("robots.txt", ROBOTS.as_bytes());
    c.escribir("descargas/ReSi.apk", b"APK");
    c.escribir("well-known/assetlinks.json", b"[{\"relation\":[]}]");
    c.escribir("modelo.glb", b"glTF");
    c.escribir(".oculto.txt", b"secreto");
    c.escribir("LICENSE", b"sin extension");
    c
}

async fn app(sitio: Option<&Path>, fotos: Option<&Path>, swagger: bool) -> Router {
    let mut config = comun::config();
    if let Some(s) = sitio {
        config.sitio = s.to_path_buf();
    }
    if let Some(f) = fotos {
        config.uploads = f.to_path_buf();
    }
    config.swagger = swagger;
    let pool = comun::pool(&config).await;
    crear_router(EstadoApp::new(pool, config))
}

async fn pedido(app: &Router, metodo: &str, ruta: &str, cabeceras: &[(&str, &str)]) -> Respuesta {
    let mut p = Request::builder().method(metodo).uri(ruta);
    for (n, v) in cabeceras {
        p = p.header(*n, *v);
    }
    pedir(app, p.body(Body::empty()).unwrap()).await
}

fn texto(r: &Respuesta) -> String {
    String::from_utf8_lossy(&r.cuerpo).into_owned()
}

fn cabecera<'a>(r: &'a Respuesta, nombre: &str) -> Option<&'a str> {
    r.cabeceras.get(nombre).map(|v| v.to_str().unwrap())
}

#[tokio::test]
async fn archivos_del_sitio_con_sus_cabeceras() {
    let s = sitio();
    let app = app(Some(&s.0), None, false).await;

    let r = pedido(&app, "GET", "/robots.txt", &[]).await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(texto(&r), ROBOTS);
    assert_eq!(cabecera(&r, "content-type"), Some("text/plain"));
    let largo = ROBOTS.len().to_string();
    assert_eq!(cabecera(&r, "content-length"), Some(largo.as_str()));
    assert_eq!(cabecera(&r, "accept-ranges"), Some("bytes"));
    assert_eq!(cabecera(&r, "cache-control"), Some("public, max-age=86400"));
    assert_eq!(cabecera(&r, "x-frame-options"), Some("DENY"));
    assert_eq!(
        cabecera(&r, "referrer-policy"),
        Some("strict-origin-when-cross-origin")
    );
    assert_eq!(
        cabecera(&r, "cross-origin-opener-policy"),
        Some("same-origin")
    );
    assert!(cabecera(&r, "etag").unwrap().starts_with('"'));
    assert!(cabecera(&r, "last-modified").unwrap().ends_with(" GMT"));
    // los archivos se sirven antes que CORS: sin cabeceras de CORS aunque el origen sea uno permitido
    let r = pedido(
        &app,
        "GET",
        "/robots.txt",
        &[("origin", "http://localhost:5173")],
    )
    .await;
    assert!(cabecera(&r, "access-control-allow-origin").is_none());

    // index.html pedido como archivo: sin charset, con ETag (no como la navegación)
    let r = pedido(&app, "GET", "/index.html", &[]).await;
    assert_eq!(cabecera(&r, "content-type"), Some("text/html"));
    assert_eq!(cabecera(&r, "cache-control"), Some("no-cache"));

    let r = pedido(&app, "GET", "/app/sw.js", &[]).await;
    assert_eq!(cabecera(&r, "content-type"), Some("text/javascript"));
    assert_eq!(cabecera(&r, "service-worker-allowed"), Some("/"));
    assert_eq!(cabecera(&r, "x-frame-options"), Some("SAMEORIGIN"));
    assert_eq!(
        cabecera(&r, "content-security-policy"),
        Some("frame-ancestors 'self'")
    );

    let r = pedido(&app, "HEAD", "/app/manifest.webmanifest", &[]).await;
    assert_eq!(r.estado, StatusCode::OK);
    assert!(r.cuerpo.is_empty());
    assert_eq!(
        cabecera(&r, "content-type"),
        Some("application/manifest+json")
    );
    assert_eq!(cabecera(&r, "content-length"), Some("2"));

    let r = pedido(&app, "GET", "/assets/index-abc.js", &[]).await;
    assert_eq!(
        cabecera(&r, "cache-control"),
        Some("public, max-age=31536000, immutable")
    );

    let r = pedido(&app, "GET", "/modelo.glb", &[]).await;
    assert_eq!(cabecera(&r, "content-type"), Some("model/gltf-binary"));

    let r = pedido(&app, "GET", "/descargas/ReSi.apk", &[]).await;
    assert_eq!(
        cabecera(&r, "content-type"),
        Some("application/vnd.android.package-archive")
    );
    assert_eq!(
        cabecera(&r, "content-disposition"),
        Some("attachment; filename=\"ReSi.apk\"")
    );
    assert_eq!(cabecera(&r, "cache-control"), Some("no-cache"));

    // detrás de HTTPS (Render), también HSTS
    let r = pedido(
        &app,
        "GET",
        "/robots.txt",
        &[("x-forwarded-proto", "https")],
    )
    .await;
    assert_eq!(
        cabecera(&r, "strict-transport-security"),
        Some("max-age=63072000; includeSubDomains")
    );
}

#[tokio::test]
async fn lo_que_no_se_sirve_como_archivo() {
    let s = sitio();
    let app = app(Some(&s.0), None, false).await;
    for ruta in [
        "/.oculto.txt",
        "/no-existe.png",
        "/app",               // carpeta: es de la navegación
        "/%2E%2E/robots.txt", // queda "/robots.txt", que sí existe (como Kestrel)
    ] {
        let r = pedido(&app, "GET", ruta, &[]).await;
        match ruta {
            "/app" => assert_eq!(texto(&r), APP, "{ruta}"),
            "/%2E%2E/robots.txt" => assert_eq!(texto(&r), ROBOTS, "{ruta}"),
            _ => {
                assert_eq!(r.estado, StatusCode::NOT_FOUND, "{ruta}");
                // el 404 pasa por las cabeceras de la API
                assert_eq!(
                    cabecera(&r, "referrer-policy"),
                    Some("no-referrer"),
                    "{ruta}"
                );
            }
        }
    }
    // sin extensión: lo toma la navegación (como en ASP.NET, donde la ruta del fallback gana)
    let r = pedido(&app, "GET", "/LICENSE", &[]).await;
    assert_eq!(texto(&r), INICIO);
    // otro método: no es un archivo
    let r = pedido(&app, "POST", "/robots.txt", &[]).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn navegacion_de_las_paginas() {
    let s = sitio();
    let app = app(Some(&s.0), None, false).await;

    let r = pedido(&app, "GET", "/", &[("origin", "http://localhost:5173")]).await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(texto(&r), INICIO);
    assert_eq!(
        cabecera(&r, "content-type"),
        Some("text/html; charset=utf-8")
    );
    assert_eq!(cabecera(&r, "cache-control"), Some("no-cache"));
    assert_eq!(cabecera(&r, "x-frame-options"), Some("DENY"));
    assert_eq!(
        cabecera(&r, "referrer-policy"),
        Some("strict-origin-when-cross-origin")
    );
    assert!(
        cabecera(&r, "content-security-policy")
            .unwrap()
            .starts_with("default-src 'self'")
    );
    assert!(cabecera(&r, "etag").is_none());
    // la navegación sí pasa por CORS
    assert_eq!(
        cabecera(&r, "access-control-allow-origin"),
        Some("http://localhost:5173")
    );

    let r = pedido(&app, "GET", "/app/canjear", &[]).await;
    assert_eq!(texto(&r), APP);
    assert_eq!(cabecera(&r, "x-frame-options"), Some("SAMEORIGIN"));

    // /APP/x es de la app (sin distinguir mayúsculas) pero con las cabeceras del resto (sí las distingue)
    let r = pedido(&app, "GET", "/APP/x", &[]).await;
    assert_eq!(texto(&r), APP);
    assert_eq!(cabecera(&r, "x-frame-options"), Some("DENY"));

    let r = pedido(&app, "GET", "/admin/escuelas", &[]).await;
    assert_eq!(texto(&r), INICIO);
    assert_eq!(cabecera(&r, "x-robots-tag"), Some("noindex, nofollow"));

    let r = pedido(&app, "HEAD", "/", &[]).await;
    assert_eq!(r.estado, StatusCode::OK);
    assert!(r.cuerpo.is_empty());

    for (metodo, ruta) in [
        ("POST", "/"),
        ("DELETE", "/app/x"),
        ("GET", "/api"),
        ("GET", "/api/no-existe"),
        ("GET", "/uploads/"),
        ("GET", "/swagger"),
    ] {
        let r = pedido(&app, metodo, ruta, &[]).await;
        assert_eq!(r.estado, StatusCode::NOT_FOUND, "{metodo} {ruta}");
        assert!(r.cuerpo.is_empty());
        assert_eq!(cabecera(&r, "x-frame-options"), Some("DENY"));
    }

    // sin la página, 404
    std::fs::remove_file(s.0.join("app/index.html")).unwrap();
    let r = pedido(&app, "GET", "/app/x", &[]).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn condiciones_y_rangos() {
    let s = sitio();
    let app = app(Some(&s.0), None, false).await;
    let r = pedido(&app, "GET", "/robots.txt", &[]).await;
    let etag = cabecera(&r, "etag").unwrap().to_string();
    let fecha = cabecera(&r, "last-modified").unwrap().to_string();

    let r = pedido(&app, "GET", "/robots.txt", &[("if-none-match", &etag)]).await;
    assert_eq!(r.estado, StatusCode::NOT_MODIFIED);
    assert!(r.cuerpo.is_empty());
    assert_eq!(cabecera(&r, "etag"), Some(etag.as_str()));
    assert_eq!(cabecera(&r, "content-type"), Some("text/plain"));
    assert_eq!(cabecera(&r, "cache-control"), Some("public, max-age=86400"));
    assert!(cabecera(&r, "content-length").is_none());

    let r = pedido(&app, "GET", "/robots.txt", &[("if-modified-since", &fecha)]).await;
    assert_eq!(r.estado, StatusCode::NOT_MODIFIED);

    let r = pedido(&app, "GET", "/robots.txt", &[("if-match", "\"otra\"")]).await;
    assert_eq!(r.estado, StatusCode::PRECONDITION_FAILED);
    assert!(cabecera(&r, "etag").is_none());
    assert_eq!(cabecera(&r, "x-frame-options"), Some("DENY"));

    let r = pedido(&app, "GET", "/robots.txt", &[("range", "bytes=0-3")]).await;
    assert_eq!(r.estado, StatusCode::PARTIAL_CONTENT);
    assert_eq!(texto(&r), "User");
    let largo = ROBOTS.len();
    assert_eq!(
        cabecera(&r, "content-range"),
        Some(format!("bytes 0-3/{largo}").as_str())
    );
    assert_eq!(cabecera(&r, "content-length"), Some("4"));

    // los últimos 3 bytes
    let r = pedido(&app, "GET", "/robots.txt", &[("range", "bytes=-3")]).await;
    assert_eq!(r.estado, StatusCode::PARTIAL_CONTENT);
    assert_eq!(texto(&r), &ROBOTS[largo - 3..]);

    let r = pedido(&app, "GET", "/robots.txt", &[("range", "bytes=100-")]).await;
    assert_eq!(r.estado, StatusCode::RANGE_NOT_SATISFIABLE);
    assert_eq!(
        cabecera(&r, "content-range"),
        Some(format!("bytes */{largo}").as_str())
    );
    assert!(r.cuerpo.is_empty());

    // varios rangos, HEAD o un If-Range que no coincide: el archivo entero
    for cabeceras in [
        vec![("range", "bytes=0-1,3-4")],
        vec![("range", "bytes=0-3"), ("if-range", "\"otra\"")],
    ] {
        let r = pedido(&app, "GET", "/robots.txt", &cabeceras).await;
        assert_eq!(r.estado, StatusCode::OK);
        assert_eq!(texto(&r), ROBOTS);
    }
    let r = pedido(&app, "HEAD", "/robots.txt", &[("range", "bytes=0-3")]).await;
    assert_eq!(r.estado, StatusCode::OK);
}

#[tokio::test]
async fn verificacion_de_android() {
    let s = sitio();
    let app = app(Some(&s.0), None, false).await;
    let r = pedido(&app, "GET", "/.well-known/assetlinks.json", &[]).await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(texto(&r), "[{\"relation\":[]}]");
    assert_eq!(cabecera(&r, "content-type"), Some("application/json"));
    assert_eq!(cabecera(&r, "cache-control"), Some("public, max-age=3600"));
    assert_eq!(cabecera(&r, "x-content-type-options"), Some("nosniff"));
    assert_eq!(cabecera(&r, "referrer-policy"), Some("no-referrer"));
    for metodo in ["HEAD", "POST"] {
        let r = pedido(&app, metodo, "/.well-known/assetlinks.json", &[]).await;
        assert_eq!(r.estado, StatusCode::NOT_FOUND, "{metodo}");
        assert!(cabecera(&r, "allow").is_none());
    }
    // sin sitio, no existe
    let sin_sitio = app_sin_sitio().await;
    let r = pedido(&sin_sitio, "GET", "/.well-known/assetlinks.json", &[]).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
}

async fn app_sin_sitio() -> Router {
    app(None, None, false).await
}

#[tokio::test]
async fn con_el_sitio_el_ruteo_ya_no_responde_405_ni_415() {
    let s = sitio();
    let con_sitio = app(Some(&s.0), None, false).await;
    let sin_sitio = app_sin_sitio().await;
    let json = [("content-type", "application/json")];
    /// Método, ruta, cabeceras y el código que da sin el sitio.
    type Caso<'a> = (&'a str, &'a str, &'a [(&'a str, &'a str)], StatusCode);
    let casos: [Caso; 5] = [
        ("POST", "/api/health", &[], StatusCode::METHOD_NOT_ALLOWED),
        (
            "OPTIONS",
            "/api/health",
            &[],
            StatusCode::METHOD_NOT_ALLOWED,
        ),
        ("DELETE", "/api/me", &[], StatusCode::METHOD_NOT_ALLOWED),
        (
            "POST",
            "/api/entregas",
            &json,
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
        ),
        ("GET", "/api/entregas/abc", &[], StatusCode::NOT_FOUND),
    ];
    for (metodo, ruta, cabeceras, sin) in casos {
        let r = pedido(&sin_sitio, metodo, ruta, cabeceras).await;
        assert_eq!(r.estado, sin, "sin sitio: {metodo} {ruta}");
        assert_eq!(
            cabecera(&r, "allow").is_some(),
            sin == StatusCode::METHOD_NOT_ALLOWED,
            "{metodo} {ruta}"
        );
        let r = pedido(&con_sitio, metodo, ruta, cabeceras).await;
        assert_eq!(
            r.estado,
            StatusCode::NOT_FOUND,
            "con sitio: {metodo} {ruta}"
        );
        assert!(cabecera(&r, "allow").is_none(), "{metodo} {ruta}");
        assert!(r.cuerpo.is_empty());
    }
}

#[tokio::test]
async fn sin_endpoint_se_consume_el_limite_general() {
    let s = sitio();
    let con_sitio = app(Some(&s.0), None, false).await;
    let sin_sitio = app_sin_sitio().await;
    let ip = [("x-forwarded-for", "203.0.113.50")];

    // sin sitio: una ruta que no existe y un método que no corresponde cuentan para el límite general
    for i in 0..120 {
        let (metodo, ruta) = if i % 2 == 0 {
            ("GET", "/no-existe")
        } else {
            ("POST", "/api/health")
        };
        let r = pedido(&sin_sitio, metodo, ruta, &ip).await;
        assert_ne!(r.estado, StatusCode::TOO_MANY_REQUESTS, "pedido {i}");
    }
    let r = pedido(&sin_sitio, "POST", "/api/health", &ip).await;
    assert_eq!(r.estado, StatusCode::TOO_MANY_REQUESTS);
    assert!(cabecera(&r, "allow").is_none());

    // con sitio: la navegación no tiene límite, pero una ruta que parece un archivo y no existe, sí
    for i in 0..121 {
        let r = pedido(&con_sitio, "GET", "/no-existe", &ip).await;
        assert_eq!(r.estado, StatusCode::OK, "pedido {i}");
    }
    for i in 0..120 {
        let r = pedido(&con_sitio, "GET", "/no-existe.png", &ip).await;
        assert_eq!(r.estado, StatusCode::NOT_FOUND, "pedido {i}");
    }
    let r = pedido(&con_sitio, "GET", "/no-existe.png", &ip).await;
    assert_eq!(r.estado, StatusCode::TOO_MANY_REQUESTS);
}

#[tokio::test]
async fn fotos_subidas() {
    let fotos = Carpeta::nueva("fotos");
    fotos.escribir("entregas/abc.jpg", b"\xff\xd8\xff\xe0JPG");
    fotos.escribir("entregas/abc.glb", b"glTF");
    for sitio_activo in [false, true] {
        let s = sitio();
        let app = app(sitio_activo.then_some(s.0.as_path()), Some(&fotos.0), false).await;
        let r = pedido(
            &app,
            "GET",
            "/uploads/entregas/abc.jpg",
            &[("origin", "http://localhost:5173")],
        )
        .await;
        assert_eq!(r.estado, StatusCode::OK);
        assert_eq!(r.cuerpo, b"\xff\xd8\xff\xe0JPG");
        assert_eq!(cabecera(&r, "content-type"), Some("image/jpeg"));
        assert!(cabecera(&r, "etag").is_some());
        // ni cabeceras de seguridad ni CORS, como en C#
        assert!(cabecera(&r, "x-content-type-options").is_none());
        assert!(cabecera(&r, "x-frame-options").is_none());
        assert!(cabecera(&r, "access-control-allow-origin").is_none());
        // sin distinguir mayúsculas en /uploads
        let r = pedido(&app, "GET", "/UPLOADS/entregas/abc.jpg", &[]).await;
        assert_eq!(r.estado, StatusCode::OK);
        // .glb sólo lo conoce el sitio, no la tabla de las fotos
        let r = pedido(&app, "GET", "/uploads/entregas/abc.glb", &[]).await;
        assert_eq!(r.estado, StatusCode::NOT_FOUND);
        let r = pedido(&app, "GET", "/uploads/entregas/no.jpg", &[]).await;
        assert_eq!(r.estado, StatusCode::NOT_FOUND);
    }
}

#[tokio::test]
async fn perfil_de_ios() {
    let s = sitio();
    for sitio_activo in [false, true] {
        let app = app(sitio_activo.then_some(s.0.as_path()), None, false).await;
        let r = pedido(
            &app,
            "GET",
            "/instalar/ReSi.mobileconfig",
            &[
                ("host", "appre-si.onrender.com"),
                ("x-forwarded-proto", "https"),
            ],
        )
        .await;
        assert_eq!(r.estado, StatusCode::OK);
        assert_eq!(
            cabecera(&r, "content-type"),
            Some("application/x-apple-aspen-config")
        );
        assert_eq!(cabecera(&r, "cache-control"), Some("no-store"));
        assert_eq!(cabecera(&r, "x-frame-options"), Some("DENY"));
        assert_eq!(
            cabecera(&r, "content-disposition"),
            Some("attachment; filename=ReSi.mobileconfig; filename*=UTF-8''ReSi.mobileconfig")
        );
        let xml = texto(&r);
        assert!(xml.contains("<string>https://appre-si.onrender.com/app/?origen=ios</string>"));
        // el ícono sale de la carpeta del sitio (en base64); sin carpeta, el perfil va sin ícono
        assert_eq!(
            xml.contains("<key>Icon</key>\n\t\t\t<data>UE5HIQ==</data>"),
            sitio_activo
        );
        assert_eq!(xml.contains("<key>Icon</key>"), sitio_activo);

        let r = pedido(&app, "HEAD", "/instalar/ReSi.mobileconfig", &[]).await;
        if sitio_activo {
            assert_eq!(r.estado, StatusCode::NOT_FOUND);
        } else {
            assert_eq!(r.estado, StatusCode::METHOD_NOT_ALLOWED);
            assert_eq!(cabecera(&r, "allow"), Some("GET"));
        }
    }
}

#[tokio::test]
async fn swagger_en_las_direcciones_de_swashbuckle() {
    let app = app(None, None, true).await;

    let r = pedido(&app, "GET", "/swagger", &[]).await;
    assert_eq!(r.estado, StatusCode::MOVED_PERMANENTLY);
    assert_eq!(cabecera(&r, "location"), Some("swagger/index.html"));
    let r = pedido(&app, "GET", "/swagger/", &[]).await;
    assert_eq!(cabecera(&r, "location"), Some("index.html"));

    let r = pedido(&app, "GET", "/swagger/index.html", &[]).await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(
        cabecera(&r, "content-type"),
        Some("text/html;charset=utf-8")
    );
    assert!(texto(&r).contains("swagger-ui"));
    let r = pedido(&app, "GET", "/swagger/swagger-initializer.js", &[]).await;
    assert!(texto(&r).contains("v1/swagger.json"));

    let r = pedido(
        &app,
        "GET",
        "/swagger/v1/swagger.json",
        &[("origin", "http://localhost:5173")],
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(
        cabecera(&r, "content-type"),
        Some("application/json;charset=utf-8")
    );
    assert!(cabecera(&r, "x-content-type-options").is_none());
    assert!(cabecera(&r, "access-control-allow-origin").is_none());
    let doc = r.json();
    assert_eq!(
        doc["components"]["securitySchemes"]["Bearer"]["scheme"],
        "bearer"
    );
    assert_eq!(
        doc["components"]["securitySchemes"]["Bearer"]["bearerFormat"],
        "JWT"
    );
    assert_eq!(doc["security"][0]["Bearer"], serde_json::json!([]));
    assert!(doc["paths"]["/instalar/ReSi.mobileconfig"]["get"].is_object());

    let r = pedido(&app, "HEAD", "/swagger/v1/swagger.json", &[]).await;
    assert!(r.cuerpo.is_empty());
    assert!(
        cabecera(&r, "content-length")
            .unwrap()
            .parse::<usize>()
            .unwrap()
            > 1000
    );

    let r = pedido(&app, "GET", "/swagger/v2/swagger.json", &[]).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
    assert!(cabecera(&r, "x-content-type-options").is_none());

    // sin ENABLE_SWAGGER, nada
    let sin = app_sin_sitio().await;
    for ruta in [
        "/swagger",
        "/swagger/index.html",
        "/swagger/v1/swagger.json",
    ] {
        let r = pedido(&sin, "GET", ruta, &[]).await;
        assert_eq!(r.estado, StatusCode::NOT_FOUND, "{ruta}");
    }
}
