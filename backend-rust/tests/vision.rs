//! Pruebas del cliente del servicio de visión contra un servidor falso local (nunca contra Roboflow):
//! qué manda (clave, umbral, imagen en el campo "file") y cómo interpreta cada respuesta.

mod comun;

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use axum::Router;
use axum::extract::{Multipart, Query, State};
use axum::http::StatusCode;
use axum::routing::post;
use resi_api::services::vision::{ResultadoVision, Vision};

/// Lo que recibió el servidor falso en el último pedido.
#[derive(Debug, Default, Clone)]
struct Recibido {
    query: HashMap<String, String>,
    campo: String,
    nombre_archivo: String,
    tipo: String,
    bytes: usize,
}

type Compartido = Arc<Mutex<Recibido>>;

async fn modelo(
    State(recibido): State<Compartido>,
    Query(query): Query<HashMap<String, String>>,
    mut formulario: Multipart,
) -> (StatusCode, String) {
    let mut r = Recibido {
        query: query.clone(),
        ..Default::default()
    };
    while let Some(parte) = formulario.next_field().await.unwrap() {
        r.campo = parte.name().unwrap_or_default().to_string();
        r.nombre_archivo = parte.file_name().unwrap_or_default().to_string();
        r.tipo = parte.content_type().unwrap_or_default().to_string();
        r.bytes = parte.bytes().await.unwrap().len();
    }
    *recibido.lock().unwrap() = r;
    match query.get("modo").map(String::as_str) {
        Some("error") => (StatusCode::INTERNAL_SERVER_ERROR, "se rompió".into()),
        Some("roto") => (StatusCode::OK, "<html>no es json</html>".into()),
        Some("raro") => (StatusCode::OK, r#"{"resultado":"desconocido"}"#.into()),
        _ => (
            StatusCode::OK,
            r#"{"predictions":[{"class":"can","confidence":0.42},{"class":"glass","confidence":0.31}]}"#.into(),
        ),
    }
}

/// Levanta el servidor falso y devuelve su dirección.
async fn servidor() -> (String, Compartido) {
    let recibido = Compartido::default();
    let app = Router::new()
        .route("/residuos/3", post(modelo))
        .with_state(recibido.clone());
    let escucha = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let direccion = escucha.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(escucha, app).await.unwrap() });
    (format!("http://{direccion}/residuos/3"), recibido)
}

fn vision(url: &str, clave: Option<&str>) -> Vision {
    let mut config = comun::config();
    config.vision_url = Some(url.to_string());
    config.vision_clave = clave.map(str::to_string);
    Vision::desde_config(&config)
}

#[tokio::test]
async fn manda_la_imagen_con_la_clave_y_toma_la_mejor_prediccion() {
    let (url, compartido) = servidor().await;
    let v = vision(&url, Some(" clave de prueba/1 "));
    assert_eq!(v.descripcion(), "modelo de visión remoto (Roboflow)");

    let r = v.analizar(&[7u8; 1234], "residuo.PNG").await;
    assert_eq!(
        r,
        ResultadoVision {
            valido: true,
            material: Some("Lata de aluminio".into()),
            confianza: 0.42,
            motivo: None,
        }
    );
    let recibido = compartido.lock().unwrap().clone();
    assert_eq!(recibido.query["api_key"], "clave de prueba/1");
    assert_eq!(recibido.query["confidence"], "10");
    assert_eq!(recibido.campo, "file");
    assert_eq!(recibido.nombre_archivo, "residuo.PNG");
    assert_eq!(recibido.tipo, "image/png");
    assert_eq!(recibido.bytes, 1234);

    // sin nombre de archivo se manda "foto.jpg"
    v.analizar(&[1, 2, 3], " ").await;
    let recibido = compartido.lock().unwrap().clone();
    assert_eq!(recibido.nombre_archivo, "foto.jpg");
    assert_eq!(recibido.tipo, "image/jpeg");
    assert_eq!(recibido.bytes, 3);
}

#[tokio::test]
async fn errores_del_servicio_rechazan_la_entrega_con_un_mensaje_claro() {
    let (url, _) = servidor().await;
    for (modo, motivo) in [
        ("error", "No se pudo analizar la imagen con la IA"),
        ("roto", "No se pudo analizar la imagen, intentá de nuevo"),
        ("raro", "Respuesta inesperada del servicio de visión"),
    ] {
        let r = vision(&format!("{url}?modo={modo}"), None)
            .analizar(&[1], "a.jpg")
            .await;
        assert_eq!(
            r,
            ResultadoVision {
                valido: false,
                material: None,
                confianza: 0.0,
                motivo: Some(motivo.into()),
            },
            "{modo}"
        );
    }
}

#[tokio::test]
async fn si_el_servicio_no_esta_responde_que_no_se_pudo_analizar() {
    // un puerto donde no escucha nadie
    let escucha = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let puerto = escucha.local_addr().unwrap().port();
    drop(escucha);
    let r = vision(&format!("http://127.0.0.1:{puerto}/x"), Some("k"))
        .analizar(&[1], "a.jpg")
        .await;
    assert!(!r.valido);
    assert_eq!(
        r.motivo.as_deref(),
        Some("No se pudo analizar la imagen, intentá de nuevo")
    );
}

#[tokio::test]
async fn sin_url_se_usa_el_validador_simulado() {
    let mut config = comun::config();
    config.vision_url = None;
    let v = Vision::desde_config(&config);
    assert_eq!(v.descripcion(), "validador SIMULADO (VISION_API_URL vacío)");
    assert!(v.analizar(&[0; 6_000], "a.jpg").await.valido);
}
