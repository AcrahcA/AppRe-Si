//! Pruebas de /api/grupos: crear, ver y editar grupos, permisos, integrantes, roles, mensajes, imagen
//! propia, notificaciones push (contra un servidor local que hace de Expo) y ruteo. Cada prueba crea su
//! escuela y alumnos en la base local, guarda las imágenes en una carpeta temporal y borra todo al
//! terminar.

mod comun;

use std::sync::Arc;
use std::time::Duration;

use axum::body::Body;
use axum::http::{HeaderMap, Request, StatusCode};
use axum::{Json, Router};
use comun::{get_con, pedir, post, put, unico};
use resi_api::models::Rol;
use resi_api::services::push::Push;
use resi_api::services::tokens;
use resi_api::{EstadoApp, crear_router};
use serde_json::{Value, json};
use sqlx::PgPool;
use tokio::sync::mpsc;

const LIMITE: &str = "limite-de-prueba";

/// Lo que recibió el servidor que hace de Expo: la cabecera `Authorization` y el cuerpo.
type Recibido = (Option<String>, Value);

/// Un servidor local que hace de Expo: devuelve su dirección y lo que le llega.
async fn servidor_push() -> (String, mpsc::UnboundedReceiver<Recibido>) {
    let (tx, rx) = mpsc::unbounded_channel();
    let app = Router::new().route(
        "/",
        axum::routing::post(move |cabeceras: HeaderMap, Json(cuerpo): Json<Value>| {
            let tx = tx.clone();
            async move {
                let auth = cabeceras
                    .get("authorization")
                    .map(|v| v.to_str().unwrap().to_string());
                tx.send((auth, cuerpo)).ok();
                Json(json!({ "data": [] }))
            }
        }),
    );
    let escucha = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/", escucha.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(escucha, app).await.unwrap() });
    (url, rx)
}

async fn siguiente(rx: &mut mpsc::UnboundedReceiver<Recibido>) -> Recibido {
    tokio::time::timeout(Duration::from_secs(10), rx.recv())
        .await
        .expect("no llegó la notificación push")
        .unwrap()
}

async fn nada_mas(rx: &mut mpsc::UnboundedReceiver<Recibido>) {
    let r = tokio::time::timeout(Duration::from_millis(300), rx.recv()).await;
    assert!(r.is_err(), "llegó una notificación de más: {r:?}");
}

/// Un alumno de prueba.
struct Alumno {
    id: i32,
    username: String,
    token: String,
}

impl Alumno {
    fn auth(&self) -> [(&str, &str); 1] {
        [("authorization", self.token.as_str())]
    }
}

/// Una escuela con un avatar, y lo necesario para crear alumnos.
struct Escuela {
    pool: PgPool,
    estado: EstadoApp,
    id: i32,
    curso: i32,
    avatar: i32,
    /// Otras escuelas creadas por la prueba (para borrarlas al final).
    otras: Vec<i32>,
    push: mpsc::UnboundedReceiver<Recibido>,
}

impl Escuela {
    async fn crear() -> Self {
        let mut config = comun::config();
        config.uploads = std::env::temp_dir().join(unico("resi_uploads"));
        let pool = comun::pool(&config).await;
        let mut estado = EstadoApp::new(pool.clone(), config);
        let (url, push) = servidor_push().await;
        estado.push = Arc::new(Push::con_url(&url, Some("clave-de-prueba".into())));

        let id = Self::nueva_escuela(&pool).await;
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
               VALUES ($1, 'Verdura', 'Avatar de prueba', 'tomate', ARRAY['Semilla'], 0, TRUE)
               RETURNING "Id""#,
        )
        .bind(unico("avatar"))
        .fetch_one(&pool)
        .await
        .unwrap();
        Self {
            pool,
            estado,
            id,
            curso,
            avatar,
            otras: vec![],
            push,
        }
    }

    async fn nueva_escuela(pool: &PgPool) -> i32 {
        sqlx::query_scalar(
            r#"INSERT INTO "Escuelas" ("Nombre", "Direccion", "Activa", "CreadaEn")
               VALUES ($1, 'Calle de prueba 123', TRUE, now()) RETURNING "Id""#,
        )
        .bind(unico("escuela"))
        .fetch_one(pool)
        .await
        .unwrap()
    }

    fn app(&self) -> Router {
        crear_router(self.estado.clone())
    }

    async fn alumno(&self, nombre: &str) -> Alumno {
        self.alumno_en(self.id, nombre, None, true).await
    }

    async fn alumno_en(
        &self,
        escuela: i32,
        nombre: &str,
        push: Option<&str>,
        activo: bool,
    ) -> Alumno {
        let username = unico("alumno");
        let id: i32 = sqlx::query_scalar(
            r#"INSERT INTO "Estudiantes"
                 ("NombreCompleto", "Username", "PasswordHash", "EscuelaId", "CursoId", "Turno",
                  "XpBanco", "TotalReciclajes", "RachaActual", "RachaMaxima", "VidasRacha",
                  "AvatarBaseId", "ExpoPushToken", "Activo", "CreadoEn")
               VALUES ($1, $2, 'sin-clave', $3, $4, 'Manana', 0, 0, 0, 0, 0, $5, $6, $7, now())
               RETURNING "Id""#,
        )
        .bind(nombre)
        .bind(&username)
        .bind(escuela)
        .bind(self.curso)
        .bind(self.avatar)
        .bind(push)
        .bind(activo)
        .fetch_one(&self.pool)
        .await
        .unwrap();
        let token =
            tokens::crear(&self.estado.config, id, &username, Rol::Estudiante, None).unwrap();
        Alumno {
            id,
            username,
            token: format!("Bearer {token}"),
        }
    }

    /// Crea un grupo por la API y devuelve su id.
    async fn grupo(&self, creador: &Alumno, nombre: &str) -> i64 {
        let r = pedir(
            &self.app(),
            post("/api/grupos", json!({ "nombre": nombre }), &creador.auth()),
        )
        .await;
        assert_eq!(r.estado, StatusCode::OK, "{:?}", r.json());
        r.json()["id"].as_i64().unwrap()
    }

    async fn sumar(&self, grupo: i64, admin: &Alumno, nuevo: &Alumno) {
        let r = pedir(
            &self.app(),
            post(
                &format!("/api/grupos/{grupo}/miembros"),
                json!({ "username": nuevo.username }),
                &admin.auth(),
            ),
        )
        .await;
        assert_eq!(r.estado, StatusCode::OK, "{:?}", r.json());
    }

    async fn limpiar(self) {
        let p = &self.pool;
        let mut escuelas = self.otras.clone();
        escuelas.push(self.id);
        // Los integrantes se borran en cascada con los grupos; los mensajes, con sus autores.
        for consulta in [
            r#"DELETE FROM "Grupos" WHERE "EscuelaId" = ANY($1)"#,
            r#"DELETE FROM "Estudiantes" WHERE "EscuelaId" = ANY($1)"#,
            r#"DELETE FROM "Cursos" WHERE "EscuelaId" = ANY($1)"#,
            r#"DELETE FROM "Escuelas" WHERE "Id" = ANY($1)"#,
        ] {
            sqlx::query(consulta)
                .bind(&escuelas)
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

fn borrar(ruta: &str, cabeceras: &[(&str, &str)]) -> Request<Body> {
    let mut p = Request::delete(ruta);
    for (n, v) in cabeceras {
        p = p.header(*n, *v);
    }
    p.body(Body::empty()).unwrap()
}

/// Cuerpo `multipart/form-data` con un archivo en el campo indicado.
fn formulario(campo: &str, contenido: &[u8]) -> Vec<u8> {
    let mut cuerpo = format!(
        "--{LIMITE}\r\nContent-Disposition: form-data; name=\"{campo}\"; filename=\"img.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n"
    )
    .into_bytes();
    cuerpo.extend(contenido);
    cuerpo.extend(format!("\r\n--{LIMITE}--\r\n").as_bytes());
    cuerpo
}

fn subir_imagen(grupo: i64, cuerpo: Vec<u8>, cabeceras: &[(&str, &str)]) -> Request<Body> {
    let mut p = Request::post(format!("/api/grupos/{grupo}/imagen")).header(
        "content-type",
        format!("multipart/form-data; boundary={LIMITE}"),
    );
    for (n, v) in cabeceras {
        p = p.header(*n, *v);
    }
    p.body(Body::from(cuerpo)).unwrap()
}

fn nombres(detalle: &Value) -> Vec<(String, String)> {
    detalle["miembros"]
        .as_array()
        .unwrap()
        .iter()
        .map(|m| {
            (
                m["nombreCompleto"].as_str().unwrap().to_string(),
                m["rol"].as_str().unwrap().to_string(),
            )
        })
        .collect()
}

#[tokio::test]
async fn sin_sesion_401_y_con_sesion_de_admin_403_sin_cuerpo() {
    let estado = comun::estado().await;
    let app = crear_router(estado.clone());
    let admin = tokens::crear(&estado.config, 1, "admin", Rol::Admin, None).unwrap();
    let admin = format!("Bearer {admin}");

    for (metodo, ruta) in [
        ("GET", "/api/grupos"),
        ("POST", "/api/grupos"),
        ("GET", "/api/grupos/1"),
        ("PUT", "/api/grupos/1"),
        ("POST", "/api/grupos/1/imagen"),
        ("PUT", "/api/grupos/1/permisos"),
        ("POST", "/api/grupos/1/miembros"),
        ("DELETE", "/api/grupos/1/miembros/2"),
        ("PUT", "/api/grupos/1/miembros/2/rol"),
        ("GET", "/api/grupos/1/mensajes"),
        ("POST", "/api/grupos/1/mensajes"),
    ] {
        let pedido = |cabeceras: &[(&str, &str)]| match (metodo, ruta) {
            ("POST", "/api/grupos/1/imagen") => {
                subir_imagen(1, formulario("imagen", b"no es una imagen"), cabeceras)
            }
            // cuerpo inválido a propósito: sin sesión no se llega a leerlo
            ("POST", _) => post(ruta, json!({}), cabeceras),
            ("PUT", _) => put(ruta, json!({ "rol": 0 }), cabeceras),
            ("DELETE", _) => borrar(ruta, cabeceras),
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
async fn el_ruteo_responde_antes_de_pedir_la_sesion() {
    let app = crear_router(comun::estado().await);
    let sin_cuerpo = |metodo: &str, ruta: &str| {
        Request::builder()
            .method(metodo)
            .uri(ruta)
            .body(Body::empty())
            .unwrap()
    };
    // `{id:int}` y `{estudianteId:int}`: si no es un número, la ruta no existe (también con otro método)
    for (metodo, ruta) in [
        ("GET", "/api/grupos/abc"),
        ("POST", "/api/grupos/1.5/imagen"),
        ("PUT", "/api/grupos/x/permisos"),
        ("DELETE", "/api/grupos/1/miembros/abc"),
        ("PUT", "/api/grupos/1/miembros/99999999999/rol"),
        ("GET", "/api/grupos/abc/mensajes"),
    ] {
        let r = pedir(&app, sin_cuerpo(metodo, ruta)).await;
        assert_eq!(r.estado, StatusCode::NOT_FOUND, "{metodo} {ruta}");
        assert!(r.cuerpo.is_empty());
    }
    // método que la ruta no tiene: 405 antes que el 401 (y que el 404 de un id que no es un número)
    for (metodo, ruta) in [
        ("DELETE", "/api/grupos/abc"),
        ("GET", "/api/grupos/1/miembros/abc/rol"),
        ("DELETE", "/api/grupos"),
        ("DELETE", "/api/grupos/1"),
        ("GET", "/api/grupos/1/imagen"),
        ("GET", "/api/grupos/1/miembros"),
        ("GET", "/api/grupos/1/miembros/2"),
        ("POST", "/api/grupos/1/miembros/2/rol"),
        ("PUT", "/api/grupos/1/mensajes"),
    ] {
        let r = pedir(&app, sin_cuerpo(metodo, ruta)).await;
        assert_eq!(r.estado, StatusCode::METHOD_NOT_ALLOWED, "{metodo} {ruta}");
    }
    // la imagen sólo acepta formularios: 415 antes que el 401 (y que el 404 de un id que no es un número)
    for ruta in ["/api/grupos/1/imagen", "/api/grupos/abc/imagen"] {
        let r = pedir(&app, post(ruta, json!({}), &[])).await;
        assert_eq!(r.estado, StatusCode::UNSUPPORTED_MEDIA_TYPE, "{ruta}");
        assert!(r.cuerpo.is_empty());
    }
}

#[tokio::test]
async fn crear_ver_y_listar_un_grupo() {
    let e = Escuela::crear().await;
    let app = e.app();
    let yo = e.alumno("Creadora Prueba").await;

    let r = pedir(
        &app,
        post(
            "/api/grupos",
            json!({ "nombre": "  Club del reciclaje  ", "imagen": "catalogo:hoja" }),
            &yo.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK, "{:?}", r.json());
    let j = r.json();
    let id = j["id"].as_i64().unwrap();
    assert_eq!(j["nombre"], "Club del reciclaje");
    assert_eq!(j["descripcion"], "");
    assert_eq!(j["imagen"], "catalogo:hoja");
    assert_eq!(j["creadorId"], yo.id);
    assert_eq!(j["miembrosPuedenEditar"], false);
    assert_eq!(j["miRol"], "Creador");
    assert_eq!(j["miembros"].as_array().unwrap().len(), 1);
    let m = &j["miembros"][0];
    assert_eq!(m["estudianteId"], yo.id);
    assert_eq!(m["username"], yo.username);
    assert_eq!(m["rol"], "Creador");
    assert!(m["unidoEn"].as_str().unwrap().ends_with('Z'));

    let r = pedir(&app, get_con(&format!("/api/grupos/{id}"), &yo.auth())).await;
    assert_eq!(r.estado, StatusCode::OK);
    let detalle = r.json();
    assert_eq!(detalle["nombre"], "Club del reciclaje");
    // la respuesta del alta lleva la hora con hasta 7 decimales (como DateTime.UtcNow); la base la
    // guarda con 6, como en C#. Los dos textos van sin ceros al final, así que se comparan como
    // fechas, con la del alta truncada a microsegundos.
    let hora = |texto: &str| chrono::DateTime::parse_from_rfc3339(texto).unwrap();
    let unido = hora(m["unidoEn"].as_str().unwrap());
    let guardado = hora(detalle["miembros"][0]["unidoEn"].as_str().unwrap());
    assert_eq!(
        guardado.timestamp_micros(),
        unido.timestamp_micros(),
        "{unido} / {guardado}"
    );
    assert_eq!(guardado.timestamp_subsec_nanos() % 1000, 0);

    let r = pedir(&app, get_con("/api/grupos", &yo.auth())).await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(
        r.json(),
        json!([{
            "id": id,
            "nombre": "Club del reciclaje",
            "descripcion": "",
            "imagen": "catalogo:hoja",
            "cantidadMiembros": 1,
            "miRol": "Creador",
            "ultimoMensaje": null,
            "ultimoMensajeEn": null,
        }])
    );

    // otro alumno no lo ve: 404 como si no existiera
    let otro = e.alumno("Otro Prueba").await;
    let r = pedir(&app, get_con(&format!("/api/grupos/{id}"), &otro.auth())).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
    assert_eq!(r.json()["status"], 404);
    let r = pedir(&app, get_con("/api/grupos", &otro.auth())).await;
    assert_eq!(r.json(), json!([]));
    let r = pedir(&app, get_con("/api/grupos/0", &yo.auth())).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
    e.limpiar().await;
}

#[tokio::test]
async fn crear_valida_nombre_y_descripcion() {
    let e = Escuela::crear().await;
    let app = e.app();
    let yo = e.alumno("Creadora Prueba").await;

    for (cuerpo, campo, mensaje) in [
        (json!({}), "Nombre", "The Nombre field is required."),
        (
            json!({ "nombre": "   " }),
            "Nombre",
            "The Nombre field is required.",
        ),
        (
            json!({ "nombre": null }),
            "Nombre",
            "The Nombre field is required.",
        ),
        (
            json!({ "nombre": "a" }),
            "Nombre",
            "The field Nombre must be a string with a minimum length of 2 and a maximum length of 60.",
        ),
        (
            json!({ "nombre": "x".repeat(61) }),
            "Nombre",
            "The field Nombre must be a string with a minimum length of 2 and a maximum length of 60.",
        ),
        (
            json!({ "nombre": "Club", "descripcion": "x".repeat(301) }),
            "Descripcion",
            "The field Descripcion must be a string with a maximum length of 300.",
        ),
    ] {
        let r = pedir(&app, post("/api/grupos", cuerpo.clone(), &yo.auth())).await;
        assert_eq!(r.estado, StatusCode::BAD_REQUEST, "{cuerpo}");
        assert_eq!(r.json()["errors"][campo], json!([mensaje]), "{cuerpo}");
    }

    // JSON que no se puede leer
    let r = pedir(
        &app,
        post("/api/grupos", json!({ "nombre": 5 }), &yo.auth()),
    )
    .await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert!(r.json()["errors"]["$"].is_array());
    let n: i64 = sqlx::query_scalar(r#"SELECT COUNT(*) FROM "Grupos" WHERE "EscuelaId" = $1"#)
        .bind(e.id)
        .fetch_one(&e.pool)
        .await
        .unwrap();
    assert_eq!(n, 0);
    e.limpiar().await;
}

#[tokio::test]
async fn editar_y_permisos() {
    let e = Escuela::crear().await;
    let app = e.app();
    let creador = e.alumno("Creadora Prueba").await;
    let miembro = e.alumno("Miembro Prueba").await;
    let grupo = e.grupo(&creador, "Club").await;
    e.sumar(grupo, &creador, &miembro).await;
    let ruta = format!("/api/grupos/{grupo}");
    let permisos = format!("/api/grupos/{grupo}/permisos");

    // un miembro no puede editar ni cambiar el permiso: 403 sin cuerpo
    let r = pedir(
        &app,
        put(&ruta, json!({ "nombre": "Otro" }), &miembro.auth()),
    )
    .await;
    assert_eq!(r.estado, StatusCode::FORBIDDEN);
    assert!(r.cuerpo.is_empty());
    let r = pedir(
        &app,
        put(
            &permisos,
            json!({ "miembrosPuedenEditar": true }),
            &miembro.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::FORBIDDEN);

    // el creador habilita a los miembros
    let r = pedir(
        &app,
        put(
            &permisos,
            json!({ "MiembrosPuedenEditar": "true" }),
            &creador.auth(),
        ),
    )
    .await;
    // un booleano como texto no se lee (System.Text.Json sólo admite números como texto)
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    let r = pedir(
        &app,
        put(
            &permisos,
            json!({ "MiembrosPuedenEditar": true }),
            &creador.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::NO_CONTENT);
    assert!(r.cuerpo.is_empty());

    // nombre con sólo espacios: se ignora; descripción e imagen se cambian
    let r = pedir(
        &app,
        put(
            &ruta,
            json!({ "descripcion": "  Para reciclar  ", "imagen": "catalogo:sol" }),
            &miembro.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK, "{:?}", r.json());
    let j = r.json();
    assert_eq!(j["nombre"], "Club");
    assert_eq!(j["descripcion"], "Para reciclar");
    assert_eq!(j["imagen"], "catalogo:sol");
    assert_eq!(j["miembrosPuedenEditar"], true);
    assert_eq!(j["miRol"], "Miembro");

    let r = pedir(
        &app,
        put(&ruta, json!({ "nombre": "  Club nuevo " }), &creador.auth()),
    )
    .await;
    assert_eq!(r.json()["nombre"], "Club nuevo");
    let r = pedir(&app, put(&ruta, json!({ "nombre": "a" }), &creador.auth())).await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);

    // sin el permiso (falta: false), el miembro vuelve a no poder
    let r = pedir(&app, put(&permisos, json!({}), &creador.auth())).await;
    assert_eq!(r.estado, StatusCode::NO_CONTENT);
    let r = pedir(&app, put(&ruta, json!({}), &miembro.auth())).await;
    assert_eq!(r.estado, StatusCode::FORBIDDEN);

    // quien no es integrante: 404
    let ajeno = e.alumno("Ajeno Prueba").await;
    let r = pedir(&app, put(&ruta, json!({}), &ajeno.auth())).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
    let r = pedir(&app, put(&permisos, json!({}), &ajeno.auth())).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
    e.limpiar().await;
}

#[tokio::test]
async fn sumar_integrantes_por_usuario_y_avisar_por_push() {
    let mut e = Escuela::crear().await;
    let app = e.app();
    let creador = e.alumno("Creadora Prueba").await;
    let grupo = e.grupo(&creador, "Club").await;
    let ruta = format!("/api/grupos/{grupo}/miembros");

    let con_token = e
        .alumno_en(e.id, "Con Token", Some("ExponentPushToken[abc]"), true)
        .await;
    // usuario sin distinguir mayúsculas y con espacios alrededor
    let r = pedir(
        &app,
        post(
            &ruta,
            json!({ "username": format!("  {}  ", con_token.username.to_uppercase()) }),
            &creador.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK, "{:?}", r.json());
    let j = r.json();
    assert_eq!(
        nombres(&j),
        vec![
            ("Creadora Prueba".into(), "Creador".into()),
            ("Con Token".into(), "Miembro".into())
        ]
    );
    let (auth, cuerpo) = siguiente(&mut e.push).await;
    assert_eq!(auth.as_deref(), Some("Bearer clave-de-prueba"));
    assert_eq!(
        cuerpo,
        json!([{
            "to": "ExponentPushToken[abc]",
            "title": "Re Sí!",
            "body": "Te sumaron al grupo Club",
            "sound": "default",
            "data": { "grupoId": grupo },
        }])
    );

    // ya es integrante: 409
    let r = pedir(
        &app,
        post(
            &ruta,
            json!({ "username": con_token.username }),
            &creador.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::CONFLICT);
    assert_eq!(r.json(), json!({ "mensaje": "Ya es integrante del grupo" }));

    // inexistente, de otra escuela o inactivo: 400
    let otra = Escuela::nueva_escuela(&e.pool).await;
    e.otras.push(otra);
    let de_otra = e.alumno_en(otra, "De Otra", None, true).await;
    let inactivo = e.alumno_en(e.id, "Inactivo", None, false).await;
    for username in ["no_existe_nadie", &de_otra.username, &inactivo.username] {
        let r = pedir(
            &app,
            post(&ruta, json!({ "username": username }), &creador.auth()),
        )
        .await;
        assert_eq!(r.estado, StatusCode::BAD_REQUEST, "{username}");
        assert_eq!(
            r.json(),
            json!({ "mensaje": "No existe un estudiante con ese usuario en tu escuela" })
        );
    }
    let r = pedir(
        &app,
        post(&ruta, json!({ "username": " " }), &creador.auth()),
    )
    .await;
    assert_eq!(
        r.json()["errors"]["Username"],
        json!(["The Username field is required."])
    );

    // un miembro no puede sumar a nadie
    let sin_token = e.alumno("Sin Token").await;
    let r = pedir(
        &app,
        post(
            &ruta,
            json!({ "username": sin_token.username }),
            &con_token.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::FORBIDDEN);

    // sin token de Expo no se avisa
    e.sumar(grupo, &creador, &sin_token).await;
    nada_mas(&mut e.push).await;
    e.limpiar().await;
}

#[tokio::test]
async fn los_integrantes_van_por_rol_y_por_nombre() {
    let e = Escuela::crear().await;
    let app = e.app();
    let creador = e.alumno("Zoe Creadora").await;
    let grupo = e.grupo(&creador, "Club").await;
    let mut alumnos = vec![];
    for nombre in ["beto", "Ángel", "Mario", "Ana", "angel"] {
        let a = e.alumno(nombre).await;
        e.sumar(grupo, &creador, &a).await;
        alumnos.push(a);
    }
    let mario = &alumnos[2];
    let r = pedir(
        &app,
        put(
            &format!("/api/grupos/{grupo}/miembros/{}/rol", mario.id),
            json!({ "rol": "Administrador" }),
            &creador.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::NO_CONTENT);

    let j = pedir(
        &app,
        get_con(&format!("/api/grupos/{grupo}"), &mario.auth()),
    )
    .await
    .json();
    assert_eq!(j["miRol"], "Administrador");
    let orden: Vec<(String, String)> = nombres(&j);
    let esperado: Vec<(String, String)> = [
        ("Zoe Creadora", "Creador"),
        ("Mario", "Administrador"),
        ("Ana", "Miembro"),
        ("angel", "Miembro"),
        ("Ángel", "Miembro"),
        ("beto", "Miembro"),
    ]
    .iter()
    .map(|(n, r)| (n.to_string(), r.to_string()))
    .collect();
    assert_eq!(orden, esperado);
    e.limpiar().await;
}

#[tokio::test]
async fn roles_y_salida_del_grupo() {
    let e = Escuela::crear().await;
    let app = e.app();
    let creador = e.alumno("Creadora Prueba").await;
    let a = e.alumno("Alumno A").await;
    let b = e.alumno("Alumno B").await;
    let grupo = e.grupo(&creador, "Club").await;
    e.sumar(grupo, &creador, &a).await;
    e.sumar(grupo, &creador, &b).await;
    let rol = |id: i32| format!("/api/grupos/{grupo}/miembros/{id}/rol");
    let miembro = |id: i32| format!("/api/grupos/{grupo}/miembros/{id}");
    let rol_de = |id: i32| {
        let pool = e.pool.clone();
        async move {
            sqlx::query_scalar::<_, String>(
                r#"SELECT "Rol" FROM "GrupoMiembros" WHERE "GrupoId" = $1 AND "EstudianteId" = $2"#,
            )
            .bind(i32::try_from(grupo).unwrap())
            .bind(id)
            .fetch_optional(&pool)
            .await
            .unwrap()
        }
    };

    // el rol como lo lee C# (`Enum.TryParse`): por nombre sin distinguir mayúsculas ni espacios alrededor,
    // por número, por número como texto o con nombres separados por comas
    for (cuerpo, esperado) in [
        (json!({ "rol": "administrador" }), "Administrador"),
        (json!({ "Rol": 2 }), "Miembro"),
        (json!({ "rol": "1" }), "Administrador"),
        (json!({ "rol": " Miembro " }), "Miembro"),
        (json!({ "rol": 1 }), "Administrador"),
        (json!({ "rol": "+2" }), "Miembro"),
        (json!({ "rol": "Creador, Administrador" }), "Administrador"),
    ] {
        let r = pedir(&app, put(&rol(a.id), cuerpo.clone(), &creador.auth())).await;
        assert_eq!(r.estado, StatusCode::NO_CONTENT, "{cuerpo}");
        assert_eq!(rol_de(a.id).await.as_deref(), Some(esperado), "{cuerpo}");
    }

    // rol de creador (también si falta): 400; rol desconocido: JSON inválido
    for cuerpo in [json!({ "rol": "Creador" }), json!({ "rol": 0 }), json!({})] {
        let r = pedir(&app, put(&rol(b.id), cuerpo.clone(), &creador.auth())).await;
        assert_eq!(r.estado, StatusCode::BAD_REQUEST, "{cuerpo}");
        assert_eq!(
            r.json(),
            json!({ "mensaje": "El rol de creador no se puede asignar" })
        );
    }
    for cuerpo in [
        // sin nombre (en C# se guardaría el número) o que no se puede leer
        json!({ "rol": 5 }),
        json!({ "rol": "5" }),
        json!({ "rol": -1 }),
        json!({ "rol": "Administrador, Miembro" }),
        json!({ "rol": "Jefe" }),
        json!({ "rol": null }),
    ] {
        let r = pedir(&app, put(&rol(b.id), cuerpo.clone(), &creador.auth())).await;
        assert_eq!(r.estado, StatusCode::BAD_REQUEST, "{cuerpo}");
        assert!(r.json()["errors"]["$"].is_array(), "{cuerpo}");
    }

    // el admin nombrado (a) no puede degradar al creador; un integrante que no existe: 404
    let r = pedir(
        &app,
        put(&rol(creador.id), json!({ "rol": "Miembro" }), &a.auth()),
    )
    .await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "El creador original no puede ser degradado" })
    );
    let r = pedir(&app, put(&rol(0), json!({ "rol": "Miembro" }), &a.auth())).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
    // un miembro (b) no puede cambiar roles
    let r = pedir(
        &app,
        put(&rol(a.id), json!({ "rol": "Miembro" }), &b.auth()),
    )
    .await;
    assert_eq!(r.estado, StatusCode::FORBIDDEN);

    // b no puede sacar a a, pero sí salir él; al creador no se lo saca ni él mismo
    let r = pedir(&app, borrar(&miembro(a.id), &b.auth())).await;
    assert_eq!(r.estado, StatusCode::FORBIDDEN);
    let r = pedir(&app, borrar(&miembro(creador.id), &creador.auth())).await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "El creador original no puede ser expulsado del grupo" })
    );
    let r = pedir(&app, borrar(&miembro(b.id), &b.auth())).await;
    assert_eq!(r.estado, StatusCode::NO_CONTENT);
    assert!(r.cuerpo.is_empty());
    assert_eq!(rol_de(b.id).await, None);
    // ya no es integrante: 404
    let r = pedir(&app, borrar(&miembro(b.id), &b.auth())).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);

    // un administrador saca a otro integrante
    let c = e.alumno("Alumno C").await;
    e.sumar(grupo, &a, &c).await;
    let r = pedir(&app, borrar(&miembro(c.id), &a.auth())).await;
    assert_eq!(r.estado, StatusCode::NO_CONTENT);
    let r = pedir(&app, borrar(&miembro(c.id), &a.auth())).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
    e.limpiar().await;
}

#[tokio::test]
async fn mensajes_del_grupo_y_push_al_resto() {
    let mut e = Escuela::crear().await;
    let app = e.app();
    let creador = e
        .alumno_en(e.id, "Creadora Prueba", Some("ExpoPushToken[yo]"), true)
        .await;
    let otro = e
        .alumno_en(e.id, "Otro Prueba", Some("ExponentPushToken[otro]"), true)
        .await;
    let sin_expo = e
        .alumno_en(e.id, "Sin Expo", Some("token-que-no-es-de-expo"), true)
        .await;
    let grupo = e.grupo(&creador, "Club").await;
    e.sumar(grupo, &creador, &otro).await;
    siguiente(&mut e.push).await;
    e.sumar(grupo, &creador, &sin_expo).await;
    nada_mas(&mut e.push).await;
    let ruta = format!("/api/grupos/{grupo}/mensajes");

    let mut ids = vec![];
    for texto in ["  Hola  ", "Segundo", "Tercero"] {
        let r = pedir(
            &app,
            post(&ruta, json!({ "texto": texto }), &creador.auth()),
        )
        .await;
        assert_eq!(r.estado, StatusCode::OK, "{:?}", r.json());
        let j = r.json();
        assert_eq!(j["autorId"], creador.id);
        assert_eq!(j["autor"], "Creadora Prueba");
        assert_eq!(j["texto"], texto.trim());
        assert!(j["enviadoEn"].as_str().unwrap().ends_with('Z'));
        ids.push(j["id"].as_i64().unwrap());

        // sólo al resto, y sólo a los tokens de Expo
        let (_, cuerpo) = siguiente(&mut e.push).await;
        assert_eq!(
            cuerpo,
            json!([{
                "to": "ExponentPushToken[otro]",
                "title": "Club",
                "body": format!("Creadora Prueba: {}", texto.trim()),
                "sound": "default",
                "data": { "grupoId": grupo },
            }])
        );
    }
    nada_mas(&mut e.push).await;

    // del más viejo al más nuevo
    let r = pedir(&app, get_con(&ruta, &otro.auth())).await;
    assert_eq!(r.estado, StatusCode::OK);
    let lista = r.json();
    let vistos: Vec<i64> = lista
        .as_array()
        .unwrap()
        .iter()
        .map(|m| m["id"].as_i64().unwrap())
        .collect();
    assert_eq!(vistos, ids);
    assert_eq!(lista[0]["texto"], "Hola");

    // después de un id (el nombre del parámetro sin distinguir mayúsculas; vale el primero)
    for consulta in [
        format!("despuesDe={}", ids[0]),
        format!("DESPUESDE={}", ids[0]),
        format!("despuesDe=%20{}%20", ids[0]),
        format!("despuesDe={}&despuesDe=abc", ids[0]),
    ] {
        let r = pedir(&app, get_con(&format!("{ruta}?{consulta}"), &otro.auth())).await;
        assert_eq!(r.estado, StatusCode::OK, "{consulta}");
        let n: Vec<i64> = r
            .json()
            .as_array()
            .unwrap()
            .iter()
            .map(|m| m["id"].as_i64().unwrap())
            .collect();
        assert_eq!(n, ids[1..], "{consulta}");
    }
    // vacío: como si no viniera
    let r = pedir(&app, get_con(&format!("{ruta}?despuesDe="), &otro.auth())).await;
    assert_eq!(r.json().as_array().unwrap().len(), 3);
    for (consulta, intentado) in [
        ("despuesDe=abc", "abc"),
        ("despuesDe=1.5", "1.5"),
        ("despuesDe=99999999999999999999", "99999999999999999999"),
        ("despuesDe=abc&despuesDe=1", "abc,1"),
    ] {
        let r = pedir(&app, get_con(&format!("{ruta}?{consulta}"), &otro.auth())).await;
        assert_eq!(r.estado, StatusCode::BAD_REQUEST, "{consulta}");
        assert_eq!(
            r.json()["errors"]["despuesDe"],
            json!([format!("The value '{intentado}' is not valid.")]),
            "{consulta}"
        );
    }

    // el resumen muestra el último mensaje
    let r = pedir(&app, get_con("/api/grupos", &otro.auth())).await;
    let resumen = &r.json()[0];
    assert_eq!(resumen["cantidadMiembros"], 3);
    assert_eq!(resumen["miRol"], "Miembro");
    assert_eq!(resumen["ultimoMensaje"], "Tercero");
    assert!(resumen["ultimoMensajeEn"].as_str().unwrap().ends_with('Z'));

    // texto vacío o largo: 400 ("" no cumple ni [Required] ni el largo mínimo)
    let falta = "The Texto field is required.";
    let largo =
        "The field Texto must be a string with a minimum length of 1 and a maximum length of 1000.";
    for (cuerpo, mensajes) in [
        (json!({ "texto": "  " }), vec![falta]),
        (json!({}), vec![falta]),
        (json!({ "texto": "" }), vec![falta, largo]),
        (json!({ "texto": "x".repeat(1001) }), vec![largo]),
    ] {
        let r = pedir(&app, post(&ruta, cuerpo.clone(), &creador.auth())).await;
        assert_eq!(r.estado, StatusCode::BAD_REQUEST, "{cuerpo}");
        assert_eq!(r.json()["errors"]["Texto"], json!(mensajes), "{cuerpo}");
    }

    // quien no es integrante: 404 al leer y al escribir
    let ajeno = e.alumno("Ajeno Prueba").await;
    let r = pedir(&app, get_con(&ruta, &ajeno.auth())).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
    let r = pedir(&app, post(&ruta, json!({ "texto": "hola" }), &ajeno.auth())).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
    nada_mas(&mut e.push).await;

    // al borrar los alumnos se borran sus mensajes
    e.limpiar().await;
}

#[tokio::test]
async fn imagen_propia_del_grupo() {
    let e = Escuela::crear().await;
    let app = e.app();
    let creador = e.alumno("Creadora Prueba").await;
    let miembro = e.alumno("Miembro Prueba").await;
    let grupo = e.grupo(&creador, "Club").await;
    e.sumar(grupo, &creador, &miembro).await;
    let jpeg = [0xFF, 0xD8, 0xFF, 0xE0, 0, 0, 0, 0];

    let r = pedir(
        &app,
        subir_imagen(grupo, formulario("imagen", &jpeg), &creador.auth()),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK, "{:?}", r.json());
    let imagen = r.json()["imagen"].as_str().unwrap().to_string();
    assert!(imagen.starts_with("/uploads/grupos/") && imagen.ends_with(".jpg"));
    let archivo = e
        .estado
        .config
        .uploads
        .join(imagen.trim_start_matches("/uploads/"));
    assert_eq!(std::fs::read(archivo).unwrap(), jpeg);

    // falta el campo, o no es una imagen
    let r = pedir(
        &app,
        subir_imagen(grupo, formulario("foto", &jpeg), &creador.auth()),
    )
    .await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json()["errors"]["imagen"],
        json!(["The imagen field is required."])
    );
    let r = pedir(
        &app,
        subir_imagen(grupo, formulario("imagen", b"texto"), &creador.auth()),
    )
    .await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "El archivo no es una imagen válida (JPG, PNG o WebP)" })
    );

    // un miembro sin permiso: 403; quien no es integrante: 404
    let r = pedir(
        &app,
        subir_imagen(grupo, formulario("imagen", &jpeg), &miembro.auth()),
    )
    .await;
    assert_eq!(r.estado, StatusCode::FORBIDDEN);
    let ajeno = e.alumno("Ajeno Prueba").await;
    let r = pedir(
        &app,
        subir_imagen(grupo, formulario("imagen", &jpeg), &ajeno.auth()),
    )
    .await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);

    // otro Content-Type: 415
    let r = pedir(
        &app,
        post(
            &format!("/api/grupos/{grupo}/imagen"),
            json!({}),
            &creador.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::UNSUPPORTED_MEDIA_TYPE);
    let guardada: Option<String> =
        sqlx::query_scalar(r#"SELECT "Imagen" FROM "Grupos" WHERE "Id" = $1"#)
            .bind(i32::try_from(grupo).unwrap())
            .fetch_one(&e.pool)
            .await
            .unwrap();
    assert_eq!(guardada.as_deref(), Some(imagen.as_str()));
    e.limpiar().await;
}

#[tokio::test]
async fn cuerpo_json_de_mas_de_30_mb_responde_413() {
    let e = Escuela::crear().await;
    let app = e.app();
    let yo = e.alumno("Creadora Prueba").await;
    let pedido = Request::post("/api/grupos")
        .header("content-type", "application/json")
        .header("content-length", "30000001")
        .header("authorization", yo.token.as_str())
        .body(Body::from("{}"))
        .unwrap();
    let r = pedir(&app, pedido).await;
    assert_eq!(r.estado, StatusCode::PAYLOAD_TOO_LARGE);
    assert!(r.cuerpo.is_empty());
    e.limpiar().await;
}
