//! Pruebas de /api/recreos y /api/entregas: estado del recreo, foto con la IA (validador simulado),
//! historial, canje en el tacho por NFC o QR y límites. Cada prueba crea su escuela, alumnos, recreos,
//! tachos y entregas en la base local, guarda las fotos en una carpeta temporal y borra todo al terminar.

mod comun;

use std::path::PathBuf;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use chrono::{DateTime, Duration, NaiveTime, Timelike, Utc};
use comun::{get_con, pedir, post, unico};
use resi_api::models::Rol;
use resi_api::services::{recreos, tokens};
use resi_api::utils::fecha;
use resi_api::{EstadoApp, crear_router};
use serde_json::{Value, json};
use sqlx::PgPool;

const LIMITE: &str = "limite-de-prueba";
const MATERIALES: [&str; 5] = [
    "Plástico PET",
    "Cartón",
    "Papel",
    "Lata de aluminio",
    "Vidrio",
];

/// Estado de la API para estas pruebas: validador de visión simulado (nunca se llama a Roboflow) y
/// fotos en una carpeta temporal.
async fn estado_de_prueba() -> (EstadoApp, PathBuf) {
    let mut config = comun::config();
    config.vision_url = None;
    config.vision_clave = None;
    let uploads = std::env::temp_dir().join(unico("resi_uploads"));
    config.uploads = uploads.clone();
    let pool = comun::pool(&config).await;
    (EstadoApp::new(pool, config), uploads)
}

/// Una escuela con un alumno (y su token), y lo necesario para armar cada caso.
struct Escuela {
    pool: PgPool,
    estado: EstadoApp,
    id: i32,
    curso: i32,
    avatar: i32,
    alumno: i32,
    token: String,
}

impl Escuela {
    async fn crear(estado: &EstadoApp) -> Self {
        let pool = estado.pool.clone();
        let id: i32 = sqlx::query_scalar(
            r#"INSERT INTO "Escuelas" ("Nombre", "Direccion", "Activa", "CreadaEn")
               VALUES ($1, 'Calle de prueba 123', TRUE, now()) RETURNING "Id""#,
        )
        .bind(unico("escuela"))
        .fetch_one(&pool)
        .await
        .unwrap();
        let curso: i32 = sqlx::query_scalar(
            r#"INSERT INTO "Cursos" ("EscuelaId", "Nombre") VALUES ($1, '4° 2°') RETURNING "Id""#,
        )
        .bind(id)
        .fetch_one(&pool)
        .await
        .unwrap();
        let avatar: i32 = sqlx::query_scalar(
            r#"INSERT INTO "Avatares" ("Nombre", "Clase", "Descripcion", "Clave", "NombresEtapas",
                                      "CostoDesbloqueo", "Activo")
               VALUES ($1, 'Verdura', 'Avatar de prueba', 'tomate', ARRAY['Semilla'], 500, TRUE)
               RETURNING "Id""#,
        )
        .bind(unico("avatar"))
        .fetch_one(&pool)
        .await
        .unwrap();
        let mut escuela = Self {
            pool,
            estado: estado.clone(),
            id,
            curso,
            avatar,
            alumno: 0,
            token: String::new(),
        };
        (escuela.alumno, escuela.token) = escuela.otro_alumno().await;
        escuela
    }

    /// Un alumno de la escuela (120 XP, 7 reciclajes, racha de 4 con último día hoy y 1 vida).
    async fn otro_alumno(&self) -> (i32, String) {
        let username = unico("alumno");
        let id: i32 = sqlx::query_scalar(
            r#"INSERT INTO "Estudiantes"
                 ("NombreCompleto", "Username", "PasswordHash", "EscuelaId", "CursoId", "Turno",
                  "XpBanco", "TotalReciclajes", "RachaActual", "RachaMaxima", "UltimoDiaRacha",
                  "VidasRacha", "AvatarBaseId", "Activo", "CreadoEn")
               VALUES ('Alumno Prueba', $1, 'sin-clave', $2, $3, 'Manana', 120, 7, 4, 9, $4, 1, $5,
                       TRUE, now())
               RETURNING "Id""#,
        )
        .bind(&username)
        .bind(self.id)
        .bind(self.curso)
        .bind(fecha::hoy_local(self.estado.config.zona))
        .bind(self.avatar)
        .fetch_one(&self.pool)
        .await
        .unwrap();
        let token =
            tokens::crear(&self.estado.config, id, &username, Rol::Estudiante, None).unwrap();
        (id, format!("Bearer {token}"))
    }

    fn auth(&self) -> [(&str, &str); 1] {
        [("authorization", self.token.as_str())]
    }

    /// Un recreo de la mañana en curso ahora (todos los días).
    async fn recreo_en_curso(&self) {
        let ahora = fecha::ahora_local(self.estado.config.zona).time();
        let desde = if ahora.hour() == 0 && ahora.minute() < 10 {
            NaiveTime::MIN
        } else {
            ahora - Duration::minutes(10)
        };
        let hasta = if ahora.hour() == 23 && ahora.minute() >= 39 {
            NaiveTime::from_hms_opt(23, 59, 59).unwrap()
        } else {
            ahora + Duration::minutes(20)
        };
        sqlx::query(
            r#"INSERT INTO "Recreos" ("EscuelaId", "Nombre", "Turno", "Modalidad", "HoraInicio",
                                     "HoraFin", "DiasSemana", "Activo")
               VALUES ($1, 'En curso', 'Manana', 'Normal', $2, $3, ARRAY[0,1,2,3,4,5,6], TRUE)"#,
        )
        .bind(self.id)
        .bind(desde)
        .bind(hasta)
        .execute(&self.pool)
        .await
        .unwrap();
    }

    async fn tacho(&self, escuela: i32, nfc: &str, qr: &str, activo: bool) -> i32 {
        sqlx::query_scalar(
            r#"INSERT INTO "Tachos" ("EscuelaId", "Ubicacion", "NfcToken", "QrCodigo", "Activo")
               VALUES ($1, 'Patio central', $2, $3, $4) RETURNING "Id""#,
        )
        .bind(escuela)
        .bind(nfc)
        .bind(qr)
        .bind(activo)
        .fetch_one(&self.pool)
        .await
        .unwrap()
    }

    async fn entrega(
        &self,
        alumno: i32,
        estado: &str,
        expira: Option<DateTime<Utc>>,
        hace_min: i64,
    ) -> i32 {
        sqlx::query_scalar(
            r#"INSERT INTO "Entregas" ("EstudianteId", "EscuelaId", "FechaHora", "Estado",
                                      "MaterialDetectado", "ConfianzaIA", "ExpiraEn", "XpOtorgada")
               VALUES ($1, $2, now() - make_interval(mins => $3), $4, 'Papel', 0.875, $5, 0)
               RETURNING "Id""#,
        )
        .bind(alumno)
        .bind(self.id)
        .bind(hace_min as i32)
        .bind(estado)
        .bind(expira)
        .fetch_one(&self.pool)
        .await
        .unwrap()
    }

    async fn fila(
        &self,
        entrega: i32,
    ) -> (String, Option<String>, Option<String>, Option<i32>, i32) {
        sqlx::query_as(
            r#"SELECT "Estado", "MotivoRechazo", "MetodoValidacion", "TachoId", "XpOtorgada"
               FROM "Entregas" WHERE "Id" = $1"#,
        )
        .bind(entrega)
        .fetch_one(&self.pool)
        .await
        .unwrap()
    }

    async fn progreso(&self) -> (i32, i32, i32) {
        sqlx::query_as(
            r#"SELECT "XpBanco", "TotalReciclajes", "RachaActual" FROM "Estudiantes" WHERE "Id" = $1"#,
        )
        .bind(self.alumno)
        .fetch_one(&self.pool)
        .await
        .unwrap()
    }

    async fn cantidad_de_entregas(&self) -> i64 {
        sqlx::query_scalar(r#"SELECT COUNT(*) FROM "Entregas" WHERE "EscuelaId" = $1"#)
            .bind(self.id)
            .fetch_one(&self.pool)
            .await
            .unwrap()
    }

    async fn limpiar(self) {
        let p = &self.pool;
        for consulta in [
            r#"DELETE FROM "Entregas" WHERE "EscuelaId" = $1"#,
            r#"DELETE FROM "Estudiantes" WHERE "EscuelaId" = $1"#,
            r#"DELETE FROM "Escuelas" WHERE "Id" = $1"#,
        ] {
            sqlx::query(consulta)
                .bind(self.id)
                .execute(p)
                .await
                .unwrap();
        }
        sqlx::query(r#"DELETE FROM "Avatares" WHERE "Id" = $1"#)
            .bind(self.avatar)
            .execute(p)
            .await
            .unwrap();
        std::fs::remove_dir_all(&self.estado.config.uploads).ok();
    }
}

/// Cuerpo `multipart/form-data`: (campo, nombre de archivo, contenido).
fn formulario(partes: &[(&str, Option<&str>, &[u8])]) -> Vec<u8> {
    let mut cuerpo = Vec::new();
    for (campo, archivo, contenido) in partes {
        cuerpo.extend(
            format!("--{LIMITE}\r\nContent-Disposition: form-data; name=\"{campo}\"").as_bytes(),
        );
        if let Some(archivo) = archivo {
            cuerpo
                .extend(format!("; filename=\"{archivo}\"\r\nContent-Type: image/jpeg").as_bytes());
        }
        cuerpo.extend(b"\r\n\r\n");
        cuerpo.extend(*contenido);
        cuerpo.extend(b"\r\n");
    }
    cuerpo.extend(format!("--{LIMITE}--\r\n").as_bytes());
    cuerpo
}

fn subir(cuerpo: Vec<u8>, token: &str) -> Request<Body> {
    Request::post("/api/entregas")
        .header(
            "content-type",
            format!("multipart/form-data; boundary={LIMITE}"),
        )
        .header("authorization", token)
        .body(Body::from(cuerpo))
        .unwrap()
}

/// Un "JPEG" (sólo la firma y ceros) de `tamano` bytes.
fn jpeg(tamano: usize) -> Vec<u8> {
    let mut v = vec![0u8; tamano];
    v[..4].copy_from_slice(&[0xFF, 0xD8, 0xFF, 0xE0]);
    v
}

fn foto(tamano: usize) -> Vec<u8> {
    formulario(&[("foto", Some("foto.jpg"), &jpeg(tamano))])
}

fn fecha_de(v: &Value) -> DateTime<Utc> {
    v.as_str().unwrap().parse().unwrap()
}

#[tokio::test]
async fn sin_sesion_401_y_con_sesion_de_admin_403_sin_cuerpo() {
    let (estado, _) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let admin = tokens::crear(&estado.config, 1, "admin", Rol::Admin, None).unwrap();
    let admin = format!("Bearer {admin}");

    for (metodo, ruta) in [
        ("GET", "/api/recreos/estado"),
        ("GET", "/api/entregas"),
        ("GET", "/api/entregas/1"),
        ("POST", "/api/entregas"),
        ("POST", "/api/entregas/1/canje"),
    ] {
        let pedido = |cabeceras: &[(&str, &str)]| match (metodo, ruta) {
            // un formulario (otro Content-Type da 415 antes de mirar la sesión) con un archivo que no
            // es una imagen: sin sesión no se llega a leerlo
            ("POST", "/api/entregas") => {
                let mut pedido = Request::post(ruta).header(
                    "content-type",
                    format!("multipart/form-data; boundary={LIMITE}"),
                );
                for (nombre, valor) in cabeceras {
                    pedido = pedido.header(*nombre, *valor);
                }
                let cuerpo = formulario(&[("foto", Some("x.jpg"), b"no es una imagen")]);
                pedido.body(Body::from(cuerpo)).unwrap()
            }
            // cuerpo inválido a propósito: sin sesión no se llega a leerlo
            ("POST", _) => post(ruta, json!({}), cabeceras),
            _ => get_con(ruta, cabeceras),
        };
        let r = pedir(&app, pedido(&[])).await;
        assert_eq!(r.estado, StatusCode::UNAUTHORIZED, "{metodo} {ruta}");
        assert!(r.cuerpo.is_empty());

        let r = pedir(&app, pedido(&[("authorization", &admin)])).await;
        assert_eq!(r.estado, StatusCode::FORBIDDEN, "{metodo} {ruta}");
        assert!(r.cuerpo.is_empty());
    }
}

#[tokio::test]
async fn estado_del_recreo_del_alumno() {
    let (estado, _) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let escuela = Escuela::crear(&estado).await;

    let r = pedir(&app, get_con("/api/recreos/estado", &escuela.auth())).await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(r.json()["activo"], false);

    escuela.recreo_en_curso().await;
    let r = pedir(&app, get_con("/api/recreos/estado", &escuela.auth())).await;
    assert_eq!(r.estado, StatusCode::OK);
    let json = r.json();
    let esperado = recreos::estado(&estado, escuela.id, "Manana")
        .await
        .unwrap();
    assert_eq!(json["activo"], true);
    assert_eq!(json["recreoActual"]["nombre"], "En curso");
    assert_eq!(json["recreosHoy"], esperado.recreos_hoy);
    escuela.limpiar().await;
}

#[tokio::test]
async fn foto_en_el_recreo_queda_pendiente_de_canje() {
    let (estado, uploads) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let escuela = Escuela::crear(&estado).await;
    escuela.recreo_en_curso().await;

    let antes = Utc::now();
    let r = pedir(&app, subir(foto(6_000), &escuela.token)).await;
    assert_eq!(r.estado, StatusCode::OK);
    let e = r.json();
    let claves: Vec<&str> = e.as_object().unwrap().keys().map(String::as_str).collect();
    assert_eq!(
        claves,
        [
            "id",
            "fechaHora",
            "estado",
            "materialDetectado",
            "confianzaIA",
            "motivoRechazo",
            "fotoUrl",
            "tacho",
            "metodoValidacion",
            "fechaCanje",
            "expiraEn",
            "xpOtorgada"
        ]
    );
    assert_eq!(e["estado"], "Pendiente");
    assert!(MATERIALES.contains(&e["materialDetectado"].as_str().unwrap()));
    assert_eq!(e["confianzaIA"], 0.9);
    assert_eq!(e["motivoRechazo"], Value::Null);
    assert_eq!(e["xpOtorgada"], 0);
    // vence a los 30 minutos (CANJE_EXPIRACION_MINUTOS)
    let expira = fecha_de(&e["expiraEn"]);
    assert!(
        expira >= antes + Duration::minutes(30) && expira <= Utc::now() + Duration::minutes(30)
    );

    // la foto queda guardada con un nombre aleatorio
    let url = e["fotoUrl"].as_str().unwrap();
    let nombre = url.strip_prefix("/uploads/entregas/").unwrap();
    assert!(nombre.ends_with(".jpg") && nombre.len() == 36, "{url}");
    assert_eq!(
        std::fs::read(uploads.join("entregas").join(nombre)).unwrap(),
        jpeg(6_000)
    );

    let (estado_fila, motivo, ..) = escuela.fila(e["id"].as_i64().unwrap() as i32).await;
    assert_eq!((estado_fila.as_str(), motivo), ("Pendiente", None));
    escuela.limpiar().await;
}

#[tokio::test]
async fn foto_chica_la_rechaza_la_ia_y_fuera_del_recreo_responde_422() {
    let (estado, _) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let escuela = Escuela::crear(&estado).await;

    // sin recreo: 422 con la entrega rechazada (y guardada), sin guardar la foto
    let r = pedir(&app, subir(foto(6_000), &escuela.token)).await;
    assert_eq!(r.estado, StatusCode::UNPROCESSABLE_ENTITY);
    let e = r.json();
    assert_eq!(e["estado"], "Rechazado");
    assert_eq!(e["motivoRechazo"], "Intento fuera del horario de recreo");
    assert_eq!(e["fotoUrl"], Value::Null);
    assert_eq!(e["confianzaIA"], Value::Null);
    let (estado_fila, motivo, ..) = escuela.fila(e["id"].as_i64().unwrap() as i32).await;
    assert_eq!(estado_fila, "Rechazado");
    assert_eq!(
        motivo.as_deref(),
        Some("Intento fuera del horario de recreo")
    );

    escuela.recreo_en_curso().await;
    let r = pedir(&app, subir(foto(1_000), &escuela.token)).await;
    assert_eq!(r.estado, StatusCode::OK);
    let e = r.json();
    assert_eq!(e["estado"], "Rechazado");
    assert_eq!(
        e["motivoRechazo"],
        "La imagen es demasiado pequeña o poco clara"
    );
    assert_eq!(e["confianzaIA"], 0.2);
    assert_eq!(e["materialDetectado"], Value::Null);
    assert_eq!(e["expiraEn"], Value::Null);
    escuela.limpiar().await;
}

fn previsualizar(cuerpo: Vec<u8>, token: &str) -> Request<Body> {
    Request::post("/api/entregas/previsualizar")
        .header(
            "content-type",
            format!("multipart/form-data; boundary={LIMITE}"),
        )
        .header("authorization", token)
        .body(Body::from(cuerpo))
        .unwrap()
}

#[tokio::test]
async fn la_vista_previa_avisa_sin_crear_entregas_ni_guardar_la_foto() {
    let (estado, uploads) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let escuela = Escuela::crear(&estado).await;

    // sin sesión: 401
    let sin_sesion = Request::post("/api/entregas/previsualizar")
        .header(
            "content-type",
            format!("multipart/form-data; boundary={LIMITE}"),
        )
        .body(Body::from(foto(2_000)))
        .unwrap();
    assert_eq!(
        pedir(&app, sin_sesion).await.estado,
        StatusCode::UNAUTHORIZED
    );

    // fuera del recreo no consulta a la IA: aviso de error, sin entrega
    let r = pedir(&app, previsualizar(foto(2_000), &escuela.token)).await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(r.json()["estado"], "error");
    assert_eq!(r.json()["mensaje"], "La cámara se habilita en el recreo");

    escuela.recreo_en_curso().await;

    // con el simulado: foto razonable -> listo, con recuadro centrado
    let r = pedir(&app, previsualizar(foto(2_000), &escuela.token)).await;
    assert_eq!(r.estado, StatusCode::OK);
    let p = r.json();
    assert_eq!(p["estado"], "listo");
    assert_eq!(p["caja"]["x"], 0.2);
    assert_eq!(p["caja"]["ancho"], 0.6);
    assert!(MATERIALES.contains(&p["material"].as_str().unwrap()));
    assert_eq!(p["confianza"], 0.9);

    // foto casi vacía -> no detecta nada, sin recuadro
    let r = pedir(&app, previsualizar(foto(500), &escuela.token)).await;
    let p = r.json();
    assert_eq!(p["estado"], "sinResiduo");
    assert_eq!(p["caja"], Value::Null);

    // lo que no es una imagen -> 400; sin el campo foto -> 400
    let texto = formulario(&[("foto", Some("foto.jpg"), b"no soy una imagen")]);
    assert_eq!(
        pedir(&app, previsualizar(texto, &escuela.token))
            .await
            .estado,
        StatusCode::BAD_REQUEST
    );
    let vacio = formulario(&[("otro", None, b"x")]);
    assert_eq!(
        pedir(&app, previsualizar(vacio, &escuela.token))
            .await
            .estado,
        StatusCode::BAD_REQUEST
    );

    // ni entregas ni archivos: sólo mirar
    let entregas: i64 =
        sqlx::query_scalar(r#"SELECT count(*) FROM "Entregas" WHERE "EstudianteId" = $1"#)
            .bind(escuela.alumno)
            .fetch_one(&escuela.pool)
            .await
            .unwrap();
    assert_eq!(entregas, 0);
    assert!(!uploads.exists());
    escuela.limpiar().await;
}

#[tokio::test]
async fn la_vista_previa_pasa_de_un_megabyte_y_tiene_su_propio_limite() {
    let (estado, _) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let escuela = Escuela::crear(&estado).await;
    escuela.recreo_en_curso().await;

    let grande = formulario(&[("foto", Some("foto.jpg"), &jpeg(1_100_000))]);
    assert_eq!(
        pedir(&app, previsualizar(grande, &escuela.token))
            .await
            .estado,
        StatusCode::BAD_REQUEST
    );

    // 50 por minuto: del 51 en adelante, 429 (el escaneo de verdad tiene su límite aparte)
    let mut ultimo = StatusCode::OK;
    for _ in 0..52 {
        ultimo = pedir(&app, previsualizar(foto(2_000), &escuela.token))
            .await
            .estado;
        if ultimo == StatusCode::TOO_MANY_REQUESTS {
            break;
        }
    }
    assert_eq!(ultimo, StatusCode::TOO_MANY_REQUESTS);
    escuela.limpiar().await;
}

#[tokio::test]
async fn la_foto_tiene_que_ser_una_imagen_y_venir_en_el_campo_foto() {
    let (estado, _) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let escuela = Escuela::crear(&estado).await;
    escuela.recreo_en_curso().await;

    let r = pedir(
        &app,
        subir(
            formulario(&[("foto", Some("x.jpg"), b"no es una imagen")]),
            &escuela.token,
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "El archivo no es una imagen válida (JPG, PNG o WebP)" })
    );
    let r = pedir(
        &app,
        subir(formulario(&[("foto", Some("x.jpg"), b"")]), &escuela.token),
    )
    .await;
    assert_eq!(r.json(), json!({ "mensaje": "No llegó ninguna imagen" }));
    assert_eq!(escuela.cantidad_de_entregas().await, 0);

    // otro campo, o el campo sin nombre de archivo: falta la foto
    for partes in [
        vec![("imagen", Some("x.jpg"), jpeg(6_000))],
        vec![("foto", None, jpeg(6_000))],
    ] {
        let partes: Vec<(&str, Option<&str>, &[u8])> = partes
            .iter()
            .map(|(c, a, b)| (*c, *a, b.as_slice()))
            .collect();
        let r = pedir(&app, subir(formulario(&partes), &escuela.token)).await;
        assert_eq!(r.estado, StatusCode::BAD_REQUEST);
        assert_eq!(
            r.cabeceras["content-type"],
            "application/problem+json; charset=utf-8"
        );
        assert_eq!(
            r.json()["errors"],
            json!({ "foto": ["The foto field is required."] })
        );
    }

    // el nombre del campo no distingue mayúsculas
    let r = pedir(
        &app,
        subir(
            formulario(&[("FOTO", Some("x.jpg"), &jpeg(6_000))]),
            &escuela.token,
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK);

    // JSON en lugar de formulario: 415 sin cuerpo
    let r = pedir(&app, post("/api/entregas", json!({}), &escuela.auth())).await;
    assert_eq!(r.estado, StatusCode::UNSUPPORTED_MEDIA_TYPE);
    assert!(r.cuerpo.is_empty());
    assert_eq!(escuela.cantidad_de_entregas().await, 1);
    escuela.limpiar().await;
}

/// Un formulario que no se puede leer: MVC lo anota como error de validación con clave vacía y el
/// mensaje de .NET. Sin Content-Type no hay formulario: falta la foto (después de pedir la sesión).
#[tokio::test]
async fn formulario_que_no_se_puede_leer() {
    let (estado, _) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let escuela = Escuela::crear(&estado).await;
    escuela.recreo_en_curso().await;
    let pedido = |cabeceras: &[(&str, &str)], cuerpo: Vec<u8>| {
        let mut pedido = Request::post("/api/entregas");
        for (nombre, valor) in cabeceras {
            pedido = pedido.header(*nombre, *valor);
        }
        pedido.body(Body::from(cuerpo)).unwrap()
    };
    let token = escuela.auth()[0];
    let error_del_formulario = |r: &comun::Respuesta, detalle: &str| {
        assert_eq!(r.estado, StatusCode::BAD_REQUEST, "{detalle}");
        assert_eq!(
            r.cabeceras["content-type"],
            "application/problem+json; charset=utf-8"
        );
        let json = r.json();
        assert_eq!(json["title"], "One or more validation errors occurred.");
        assert_eq!(
            json["errors"],
            json!({ "": [format!("Failed to read the request form. {detalle}")] })
        );
    };

    // sin Content-Type: sin sesión 401; con sesión, falta la foto
    let r = pedir(&app, pedido(&[], b"x".to_vec())).await;
    assert_eq!(r.estado, StatusCode::UNAUTHORIZED);
    let r = pedir(&app, pedido(&[token], b"x".to_vec())).await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json()["errors"],
        json!({ "foto": ["The foto field is required."] })
    );

    let r = pedir(
        &app,
        pedido(
            &[token, ("content-type", "multipart/form-data")],
            foto(6_000),
        ),
    )
    .await;
    error_del_formulario(&r, "Missing content-type boundary.");

    let cortado = format!(
        "--{LIMITE}\r\nContent-Disposition: form-data; name=\"foto\"; filename=\"a.jpg\"\r\n\r\nsin cierre"
    );
    let multipart = format!("multipart/form-data; boundary={LIMITE}");
    let r = pedir(
        &app,
        pedido(&[token, ("content-type", &multipart)], cortado.into_bytes()),
    )
    .await;
    error_del_formulario(
        &r,
        "Unexpected end of Stream, the content may have already been read by another component. ",
    );

    // un Content-Length que ya pasa el límite: no se lee el cuerpo
    let largo = (resi_api::handlers::entregas::LIMITE_PEDIDO_FOTO + 1).to_string();
    let r = pedir(
        &app,
        pedido(
            &[
                token,
                ("content-type", &multipart),
                ("content-length", &largo),
            ],
            Vec::new(),
        ),
    )
    .await;
    error_del_formulario(
        &r,
        "Request body too large. The max request body size is 8454144 bytes.",
    );
    assert_eq!(escuela.cantidad_de_entregas().await, 0);
    escuela.limpiar().await;
}

/// Como el ruteo de ASP.NET, que decide antes que la autorización: un método que la ruta no tiene
/// (405), un id que no es un número (404) o un pedido que no es un formulario (415) responden igual con
/// o sin sesión, sin cuerpo, y no cuentan para el límite de escaneo.
#[tokio::test]
async fn el_ruteo_responde_antes_de_pedir_la_sesion() {
    let (estado, _) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let escuela = Escuela::crear(&estado).await;
    let con_metodo = |metodo: &str, ruta: &str, cabeceras: &[(&str, &str)]| {
        let mut pedido = Request::builder().method(metodo).uri(ruta);
        for (nombre, valor) in cabeceras {
            pedido = pedido.header(*nombre, *valor);
        }
        pedido.body(Body::empty()).unwrap()
    };

    for sesion in [vec![], escuela.auth().to_vec()] {
        for (metodo, ruta, esperado) in [
            ("DELETE", "/api/me", StatusCode::METHOD_NOT_ALLOWED),
            ("DELETE", "/api/entregas", StatusCode::METHOD_NOT_ALLOWED),
            ("POST", "/api/entregas/1", StatusCode::METHOD_NOT_ALLOWED),
            ("GET", "/api/entregas/abc", StatusCode::NOT_FOUND),
            // el 405 gana aunque el id no sea un número, como en ASP.NET
            (
                "DELETE",
                "/api/entregas/abc",
                StatusCode::METHOD_NOT_ALLOWED,
            ),
            ("POST", "/api/entregas/1.5/canje", StatusCode::NOT_FOUND),
            ("POST", "/api/entregas/%FF/canje", StatusCode::NOT_FOUND),
            ("POST", "/api/entregas", StatusCode::UNSUPPORTED_MEDIA_TYPE),
        ] {
            let mut cabeceras = sesion.clone();
            if esperado == StatusCode::UNSUPPORTED_MEDIA_TYPE {
                cabeceras.push(("content-type", "application/json"));
            }
            let r = pedir(&app, con_metodo(metodo, ruta, &cabeceras)).await;
            let quien = if sesion.is_empty() {
                "sin sesión"
            } else {
                "con sesión"
            };
            assert_eq!(r.estado, esperado, "{metodo} {ruta} {quien}");
            assert!(r.cuerpo.is_empty(), "{metodo} {ruta} {quien}");
            assert!(r.cabeceras.get("www-authenticate").is_none());
        }
    }
    // el 405 de login no gasta el límite de acceso (30 por minuto por IP): es una política del endpoint
    for _ in 0..31 {
        let r = pedir(&app, con_metodo("GET", "/api/auth/login", &[])).await;
        assert_eq!(r.estado, StatusCode::METHOD_NOT_ALLOWED);
    }

    // 7 pedidos que no son formularios no gastan el límite de 6 fotos por minuto
    for _ in 0..7 {
        let pedido = con_metodo(
            "POST",
            "/api/entregas",
            &[("content-type", "text/plain"), escuela.auth()[0]],
        );
        assert_eq!(
            pedir(&app, pedido).await.estado,
            StatusCode::UNSUPPORTED_MEDIA_TYPE
        );
    }
    escuela.recreo_en_curso().await;
    let r = pedir(&app, subir(foto(6_000), &escuela.token)).await;
    assert_eq!(r.estado, StatusCode::OK);
    escuela.limpiar().await;
}

#[tokio::test]
async fn con_cinco_pendientes_no_deja_escanear_otra() {
    let (estado, _) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let escuela = Escuela::crear(&estado).await;
    escuela.recreo_en_curso().await;
    let vigente = Some(Utc::now() + Duration::minutes(20));
    let mut pendientes = Vec::new();
    for i in 0..5 {
        pendientes.push(
            escuela
                .entrega(escuela.alumno, "Pendiente", vigente, i)
                .await,
        );
    }
    let r = pedir(&app, subir(foto(6_000), &escuela.token)).await;
    assert_eq!(r.estado, StatusCode::CONFLICT);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "Tenés 5 residuos sin validar. Llevalos al tacho antes de escanear otro." })
    );

    // si una venció, se rechaza sola y deja lugar
    sqlx::query(
        r#"UPDATE "Entregas" SET "ExpiraEn" = now() - interval '1 minute' WHERE "Id" = $1"#,
    )
    .bind(pendientes[0])
    .execute(&escuela.pool)
    .await
    .unwrap();
    let r = pedir(&app, subir(foto(6_000), &escuela.token)).await;
    assert_eq!(r.estado, StatusCode::OK);
    let (estado_fila, motivo, ..) = escuela.fila(pendientes[0]).await;
    assert_eq!(estado_fila, "Rechazado");
    assert_eq!(
        motivo.as_deref(),
        Some("Expiró el tiempo para validar en el tacho")
    );
    escuela.limpiar().await;
}

#[tokio::test]
async fn historial_filtro_y_una_entrega() {
    let (estado, _) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let escuela = Escuela::crear(&estado).await;
    let canjeada = escuela.entrega(escuela.alumno, "Canjeado", None, 30).await;
    let vencida = escuela
        .entrega(
            escuela.alumno,
            "Pendiente",
            Some(Utc::now() - Duration::minutes(5)),
            20,
        )
        .await;
    let pendiente = escuela
        .entrega(
            escuela.alumno,
            "Pendiente",
            Some(Utc::now() + Duration::minutes(5)),
            10,
        )
        .await;
    let (otro, token_otro) = escuela.otro_alumno().await;
    let ajena = escuela.entrega(otro, "Canjeado", None, 5).await;

    // de la más nueva a la más vieja; la vencida queda rechazada
    let r = pedir(&app, get_con("/api/entregas", &escuela.auth())).await;
    assert_eq!(r.estado, StatusCode::OK);
    let lista = r.json();
    let ids: Vec<i64> = lista
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["id"].as_i64().unwrap())
        .collect();
    assert_eq!(ids, [pendiente as i64, vencida as i64, canjeada as i64]);
    assert_eq!(lista[1]["estado"], "Rechazado");
    assert_eq!(
        lista[1]["motivoRechazo"],
        "Expiró el tiempo para validar en el tacho"
    );
    assert_eq!(lista[0]["confianzaIA"], 0.875);

    for query in ["estado=Canjeado", "Estado=canjeado", "estado=2"] {
        let r = pedir(
            &app,
            get_con(&format!("/api/entregas?{query}"), &escuela.auth()),
        )
        .await;
        let ids: Vec<i64> = r
            .json()
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e["id"].as_i64().unwrap())
            .collect();
        assert_eq!(ids, [canjeada as i64], "{query}");
    }
    let r = pedir(&app, get_con("/api/entregas?estado=todas", &escuela.auth())).await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json()["errors"],
        json!({ "estado": ["The value 'todas' is not valid."] })
    );
    let r = pedir(&app, get_con("/api/entregas?estado=7", &escuela.auth())).await;
    assert_eq!(
        r.json()["errors"],
        json!({ "estado": ["The value '7' is invalid."] })
    );

    // una entrega: la propia sí, la de otro alumno no (404 como `NotFound()`), y un id que no es número
    // no es una ruta
    let r = pedir(
        &app,
        get_con(&format!("/api/entregas/{canjeada}"), &escuela.auth()),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(r.json()["id"], canjeada);
    let r = pedir(
        &app,
        get_con(&format!("/api/entregas/{ajena}"), &escuela.auth()),
    )
    .await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
    assert_eq!(
        r.cabeceras["content-type"],
        "application/problem+json; charset=utf-8"
    );
    assert_eq!(r.json()["title"], "Not Found");
    let r = pedir(&app, get_con("/api/entregas/abc", &escuela.auth())).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
    assert!(r.cuerpo.is_empty());
    let r = pedir(
        &app,
        get_con(
            &format!("/api/entregas/{ajena}"),
            &[("authorization", &token_otro)],
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK);
    escuela.limpiar().await;
}

#[tokio::test]
async fn canje_por_nfc_y_por_qr_suma_experiencia_una_sola_vez() {
    let (estado, _) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let escuela = Escuela::crear(&estado).await;
    let codigo = unico("T").to_uppercase();
    let nfc = format!("04A23B{codigo}");
    let qr = format!("RESI-{codigo}");
    let tacho = escuela.tacho(escuela.id, &nfc, &qr, true).await;
    let vigente = Some(Utc::now() + Duration::minutes(20));
    let primera = escuela
        .entrega(escuela.alumno, "Pendiente", vigente, 2)
        .await;
    let segunda = escuela
        .entrega(escuela.alumno, "Pendiente", vigente, 1)
        .await;

    // el ID del chip con ':' y en minúsculas coincide con el cargado en el panel
    let leido = format!("04:a2:3b:{}", codigo.to_lowercase());
    let r = pedir(
        &app,
        post(
            &format!("/api/entregas/{primera}/canje"),
            json!({ "metodo": "NFC", "codigo": leido }),
            &escuela.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK);
    let c = r.json();
    let claves: Vec<&str> = c.as_object().unwrap().keys().map(String::as_str).collect();
    assert_eq!(
        claves,
        ["entrega", "xpBanco", "rachaActual", "totalReciclajes"]
    );
    assert_eq!(c["entrega"]["estado"], "Canjeado");
    assert_eq!(c["entrega"]["tacho"], "Patio central");
    assert_eq!(c["entrega"]["metodoValidacion"], "NFC");
    assert_eq!(c["entrega"]["xpOtorgada"], 50);
    assert!(fecha_de(&c["entrega"]["fechaCanje"]) <= Utc::now());
    // 120 + 50 XP, 7 + 1 reciclajes; la racha ya contaba hoy
    assert_eq!(
        (
            c["xpBanco"].clone(),
            c["totalReciclajes"].clone(),
            c["rachaActual"].clone()
        ),
        (json!(170), json!(8), json!(4))
    );
    assert_eq!(escuela.progreso().await, (170, 8, 4));
    assert_eq!(
        escuela.fila(primera).await,
        ("Canjeado".into(), None, Some("NFC".into()), Some(tacho), 50)
    );

    // ya canjeada
    let r = pedir(
        &app,
        post(
            &format!("/api/entregas/{primera}/canje"),
            json!({ "metodo": "NFC", "codigo": nfc }),
            &escuela.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "Esta entrega no está pendiente de canje" })
    );

    // QR (con el método como número): 1 = QR
    let r = pedir(
        &app,
        post(
            &format!("/api/entregas/{segunda}/canje"),
            json!({ "metodo": 1, "codigo": qr }),
            &escuela.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(r.json()["entrega"]["metodoValidacion"], "QR");
    assert_eq!(escuela.progreso().await, (220, 9, 4));
    escuela.limpiar().await;
}

#[tokio::test]
async fn canje_rechazado_por_codigo_vencimiento_o_entrega_ajena() {
    let (estado, _) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let escuela = Escuela::crear(&estado).await;
    let otra = Escuela::crear(&estado).await;
    let codigo = unico("T").to_uppercase();
    escuela
        .tacho(
            escuela.id,
            &format!("INACTIVO{codigo}"),
            &format!("QRI{codigo}"),
            false,
        )
        .await;
    otra.tacho(
        otra.id,
        &format!("AJENO{codigo}"),
        &format!("QRA{codigo}"),
        true,
    )
    .await;
    let vigente = Some(Utc::now() + Duration::minutes(20));
    let pendiente = escuela
        .entrega(escuela.alumno, "Pendiente", vigente, 1)
        .await;
    let canje = |id: i32, cuerpo: Value| {
        post(
            &format!("/api/entregas/{id}/canje"),
            cuerpo,
            &escuela.auth(),
        )
    };

    for (cuerpo, mensaje) in [
        (
            json!({ "metodo": "NFC", "codigo": format!("INACTIVO{codigo}") }),
            "Ese sticker NFC no corresponde a un tacho activo de tu escuela",
        ),
        (
            json!({ "codigo": format!("AJENO{codigo}") }),
            "Ese sticker NFC no corresponde a un tacho activo de tu escuela",
        ),
        (
            json!({ "metodo": "qr", "codigo": " - : " }),
            "Ese código QR no corresponde a un tacho activo de tu escuela",
        ),
    ] {
        let r = pedir(&app, canje(pendiente, cuerpo)).await;
        assert_eq!(r.estado, StatusCode::BAD_REQUEST);
        assert_eq!(r.json(), json!({ "mensaje": mensaje }));
    }
    assert_eq!(escuela.fila(pendiente).await.0, "Pendiente");

    // sin código: validación de ASP.NET
    let r = pedir(&app, canje(pendiente, json!({ "metodo": "QR" }))).await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json()["errors"],
        json!({ "Codigo": ["The Codigo field is required."] })
    );

    // vencida: queda rechazada aunque el código no importe
    let vencida = escuela
        .entrega(
            escuela.alumno,
            "Pendiente",
            Some(Utc::now() - Duration::seconds(5)),
            1,
        )
        .await;
    let r = pedir(&app, canje(vencida, json!({ "codigo": "x" }))).await;
    assert_eq!(
        r.json(),
        json!({ "mensaje": "Expiró el tiempo para validar en el tacho" })
    );
    let (estado_fila, motivo, ..) = escuela.fila(vencida).await;
    assert_eq!(
        (estado_fila.as_str(), motivo.as_deref()),
        (
            "Rechazado",
            Some("Expiró el tiempo para validar en el tacho")
        )
    );

    // de otro alumno o inexistente: 404 con mensaje
    let ajena = otra.entrega(otra.alumno, "Pendiente", vigente, 1).await;
    for id in [ajena, 0] {
        let r = pedir(&app, canje(id, json!({ "codigo": "x" }))).await;
        assert_eq!(r.estado, StatusCode::NOT_FOUND);
        assert_eq!(r.json(), json!({ "mensaje": "Entrega no encontrada" }));
    }
    assert_eq!(escuela.progreso().await, (120, 7, 4));
    escuela.limpiar().await;
    otra.limpiar().await;
}

#[tokio::test]
async fn canjes_simultaneos_de_la_misma_entrega_dan_la_experiencia_una_vez() {
    let (estado, _) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let escuela = Escuela::crear(&estado).await;
    let codigo = unico("T").to_uppercase();
    escuela
        .tacho(
            escuela.id,
            &format!("N{codigo}"),
            &format!("Q{codigo}"),
            true,
        )
        .await;
    let pendiente = escuela
        .entrega(
            escuela.alumno,
            "Pendiente",
            Some(Utc::now() + Duration::minutes(20)),
            1,
        )
        .await;

    let pedidos = (0..5).map(|_| {
        let app = app.clone();
        let pedido = post(
            &format!("/api/entregas/{pendiente}/canje"),
            json!({ "codigo": format!("N{codigo}") }),
            &escuela.auth(),
        );
        tokio::spawn(async move { pedir(&app, pedido).await.estado })
    });
    let mut estados = Vec::new();
    for p in pedidos {
        estados.push(p.await.unwrap());
    }
    assert_eq!(
        estados.iter().filter(|e| **e == StatusCode::OK).count(),
        1,
        "{estados:?}"
    );
    assert_eq!(
        estados
            .iter()
            .filter(|e| **e == StatusCode::BAD_REQUEST)
            .count(),
        4,
        "{estados:?}"
    );
    assert_eq!(escuela.progreso().await, (170, 8, 4));
    escuela.limpiar().await;
}

#[tokio::test]
async fn limite_de_seis_fotos_por_minuto_y_tamano_maximo() {
    let (estado, _) = estado_de_prueba().await;
    let app = crear_router(estado.clone());
    let escuela = Escuela::crear(&estado).await;

    // un pedido demasiado grande no llega a guardarse: 400 de validación, como MVC
    let grande = foto(resi_api::handlers::entregas::LIMITE_PEDIDO_FOTO);
    let r = pedir(&app, subir(grande, &escuela.token)).await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json()["errors"],
        json!({ "": ["Failed to read the request form. Request body too large. The max request body size is 8454144 bytes."] })
    );

    // cuenta cualquier pedido, aunque falle (el de arriba fue el primero)
    for _ in 0..5 {
        let r = pedir(&app, subir(formulario(&[]), &escuela.token)).await;
        assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    }
    let r = pedir(&app, subir(foto(6_000), &escuela.token)).await;
    assert_eq!(r.estado, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "Demasiados intentos seguidos. Esperá un momento y probá de nuevo." })
    );
    // el resto de las rutas sigue andando, y otro alumno tiene su propio límite
    let r = pedir(&app, get_con("/api/entregas", &escuela.auth())).await;
    assert_eq!(r.estado, StatusCode::OK);
    let (_, otro) = escuela.otro_alumno().await;
    let r = pedir(&app, subir(formulario(&[]), &otro)).await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(escuela.cantidad_de_entregas().await, 0);
    escuela.limpiar().await;
}
