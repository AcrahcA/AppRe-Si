//! Pruebas del endpoint /api/health y de lo común a toda la API (cabeceras, CORS, 404, OpenAPI).

mod comun;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use resi_api::config::ConfigBase;
use resi_api::{EstadoApp, crear_router, database};
use serde_json::Value;
use tower::ServiceExt;

async fn pedir(
    app: axum::Router,
    pedido: Request<Body>,
) -> (StatusCode, axum::http::HeaderMap, Vec<u8>) {
    let r = app.oneshot(pedido).await.unwrap();
    let estado = r.status();
    let cabeceras = r.headers().clone();
    let cuerpo = r.into_body().collect().await.unwrap().to_bytes().to_vec();
    (estado, cabeceras, cuerpo)
}

fn get(ruta: &str) -> Request<Body> {
    Request::get(ruta).body(Body::empty()).unwrap()
}

#[tokio::test]
async fn health_responde_igual_que_la_api_de_csharp() {
    let app = crear_router(comun::estado().await);
    let (estado, cabeceras, cuerpo) = pedir(app, get("/api/health")).await;
    assert_eq!(estado, StatusCode::OK);
    assert_eq!(cabeceras["content-type"], "application/json; charset=utf-8");

    let json: Value = serde_json::from_slice(&cuerpo).unwrap();
    // mismas claves que la respuesta real de C#: {"ok":true,"baseDeDatos":"conectada","hora":"...Z"}
    let mut claves: Vec<&str> = json
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    claves.sort();
    assert_eq!(claves, ["baseDeDatos", "hora", "ok"]);
    assert_eq!(json["ok"], true);
    assert_eq!(json["baseDeDatos"], "conectada");
    let hora = json["hora"].as_str().unwrap();
    assert!(
        hora.ends_with('Z') && hora.len() >= 20,
        "hora con formato inesperado: {hora}"
    );
    chrono::DateTime::parse_from_rfc3339(hora).unwrap();
}

#[tokio::test]
async fn health_avisa_503_si_la_base_no_responde() {
    let config = comun::config();
    // puerto donde no hay ningún PostgreSQL
    let sin_base = ConfigBase {
        puerto: 1,
        ..config.base.clone()
    };
    let app = crear_router(EstadoApp::new(
        database::conectar_perezoso(&sin_base),
        config,
    ));
    let (estado, _, cuerpo) = pedir(app, get("/api/health")).await;
    assert_eq!(estado, StatusCode::SERVICE_UNAVAILABLE);
    let json: Value = serde_json::from_slice(&cuerpo).unwrap();
    assert_eq!(json["ok"], false);
    assert_eq!(json["baseDeDatos"], "sin conexión");
}

#[tokio::test]
async fn pone_las_cabeceras_de_seguridad() {
    let app = crear_router(comun::estado().await);
    let (_, cabeceras, _) = pedir(app, get("/api/health")).await;
    assert_eq!(cabeceras["x-content-type-options"], "nosniff");
    assert_eq!(cabeceras["x-frame-options"], "DENY");
    assert_eq!(cabeceras["referrer-policy"], "no-referrer");
}

#[tokio::test]
async fn una_ruta_inexistente_da_404_sin_cuerpo() {
    let app = crear_router(comun::estado().await);
    let (estado, _, cuerpo) = pedir(app, get("/api/no-existe")).await;
    assert_eq!(estado, StatusCode::NOT_FOUND);
    assert!(cuerpo.is_empty());
}

#[tokio::test]
async fn cors_sólo_acepta_los_origenes_configurados() {
    let estado = comun::estado().await;
    let permitido = estado.config.cors_origenes[0].clone();
    let estado_tiene_un_origen = estado.config.cors_origenes.len() == 1;
    let app = crear_router(estado);

    let preflight = |origen: &str| {
        Request::options("/api/health")
            .header("origin", origen)
            .header("access-control-request-method", "GET")
            .header("access-control-request-headers", "authorization")
            .body(Body::empty())
            .unwrap()
    };
    // Como ASP.NET: 204, devuelve el método y las cabeceras pedidas, y con las cabeceras de seguridad.
    let (estado, cabeceras, _) = pedir(app.clone(), preflight(&permitido)).await;
    assert_eq!(estado, StatusCode::NO_CONTENT);
    assert_eq!(cabeceras["access-control-allow-origin"], permitido.as_str());
    assert_eq!(cabeceras["access-control-allow-methods"], "GET");
    assert_eq!(cabeceras["access-control-allow-headers"], "authorization");
    assert_eq!(cabeceras["x-content-type-options"], "nosniff");
    // El preflight no pasa por el ruteo: sin la cabecera `Allow` que axum agrega a un método que falta.
    assert!(cabeceras.get("allow").is_none());
    // Con un solo origen configurado, ASP.NET no pone `Vary` (tower-http sí, y se saca).
    if estado_tiene_un_origen {
        assert!(cabeceras.get("vary").is_none());
    }

    let (estado, cabeceras, _) =
        pedir(app.clone(), preflight("https://sitio-desconocido.com")).await;
    assert_eq!(estado, StatusCode::NO_CONTENT);
    assert!(cabeceras.get("access-control-allow-origin").is_none());
    assert!(cabeceras.get("allow").is_none());

    // Un OPTIONS sin las dos cabeceras del preflight no es preflight: sigue al ruteo como un pedido
    // común (405 con `Allow`) y, si el origen está permitido, con las cabeceras de CORS de siempre.
    let comun = |origen: Option<&str>| {
        let mut pedido = Request::options("/api/health");
        if let Some(o) = origen {
            pedido = pedido.header("origin", o);
        }
        pedido.body(Body::empty()).unwrap()
    };
    let (estado, cabeceras, cuerpo) = pedir(app.clone(), comun(None)).await;
    assert_eq!(estado, StatusCode::METHOD_NOT_ALLOWED);
    assert_eq!(cabeceras["allow"], "GET,HEAD");
    assert!(cabeceras.get("access-control-allow-origin").is_none());
    assert!(cuerpo.is_empty());
    let (estado, cabeceras, _) = pedir(app, comun(Some(&permitido))).await;
    assert_eq!(estado, StatusCode::METHOD_NOT_ALLOWED);
    assert_eq!(cabeceras["access-control-allow-origin"], permitido.as_str());
    assert!(cabeceras.get("access-control-allow-methods").is_none());
}

#[tokio::test]
async fn publica_la_documentacion_openapi() {
    let mut estado = comun::estado().await;
    let mut config = (*estado.config).clone();
    config.swagger = true;
    estado.config = std::sync::Arc::new(config);
    let app = crear_router(estado);
    let (codigo, _, cuerpo) = pedir(app, get("/swagger/v1/swagger.json")).await;
    assert_eq!(codigo, StatusCode::OK);
    let doc: Value = serde_json::from_slice(&cuerpo).unwrap();
    assert_eq!(doc["info"]["title"], "Re Sí API");
    assert!(doc["paths"]["/api/health"]["get"].is_object());
}

#[tokio::test]
async fn vary_origin_sólo_con_varios_origenes_y_un_origen_permitido() {
    let mut estado = comun::estado().await;
    let mut config = (*estado.config).clone();
    config.cors_origenes = vec!["http://uno.example".into(), "http://dos.example".into()];
    estado.config = std::sync::Arc::new(config);
    let app = crear_router(estado);
    let con_origen = |origen: &str| {
        Request::get("/api/health")
            .header("origin", origen)
            .body(Body::empty())
            .unwrap()
    };
    let (_, cabeceras, _) = pedir(app.clone(), con_origen("http://dos.example")).await;
    assert_eq!(
        cabeceras["access-control-allow-origin"],
        "http://dos.example"
    );
    assert_eq!(
        cabeceras.get_all("vary").iter().collect::<Vec<_>>(),
        ["Origin"]
    );
    let (_, cabeceras, _) = pedir(app.clone(), con_origen("http://otro.example")).await;
    assert!(cabeceras.get("vary").is_none());
    let (_, cabeceras, _) = pedir(app, get("/api/health")).await;
    assert!(cabeceras.get("vary").is_none());
}

#[tokio::test]
async fn una_ruta_con_un_nulo_da_400_como_kestrel() {
    let app = crear_router(comun::estado().await);
    for ruta in ["/api/health%00", "/robots.txt%00", "/a%00b/c"] {
        let (codigo, cabeceras, cuerpo) = pedir(app.clone(), get(ruta)).await;
        assert_eq!(codigo, StatusCode::BAD_REQUEST, "{ruta}");
        assert!(cuerpo.is_empty());
        assert_eq!(cabeceras["connection"], "close");
        assert!(cabeceras.get("x-content-type-options").is_none());
    }
}
