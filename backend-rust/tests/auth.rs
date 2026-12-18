//! Pruebas de /api/auth: registro, login de alumnos, sesión del panel con cookie, anti-CSRF y límites.
//! Cada prueba crea su propia escuela, curso y avatar en la base local y los borra al terminar.

mod comun;

use std::sync::atomic::{AtomicU32, Ordering};

use axum::Router;
use axum::body::Body;
use axum::http::{HeaderMap, Request, StatusCode};
use axum::routing::get;
use http_body_util::BodyExt;
use resi_api::middleware::autenticacion::{AuthEstudiante, autenticar};
use resi_api::{EstadoApp, crear_router};
use serde_json::{Value, json};
use sqlx::PgPool;
use tower::ServiceExt;

struct Respuesta {
    estado: StatusCode,
    cabeceras: HeaderMap,
    cuerpo: Vec<u8>,
}

impl Respuesta {
    fn json(&self) -> Value {
        serde_json::from_slice(&self.cuerpo)
            .unwrap_or_else(|_| panic!("no es JSON: {:?}", String::from_utf8_lossy(&self.cuerpo)))
    }

    fn cookies(&self) -> Vec<String> {
        self.cabeceras
            .get_all("set-cookie")
            .iter()
            .map(|v| v.to_str().unwrap().to_string())
            .collect()
    }
}

async fn pedir(app: &Router, pedido: Request<Body>) -> Respuesta {
    let r = app.clone().oneshot(pedido).await.unwrap();
    Respuesta {
        estado: r.status(),
        cabeceras: r.headers().clone(),
        cuerpo: r.into_body().collect().await.unwrap().to_bytes().to_vec(),
    }
}

fn post(ruta: &str, cuerpo: Value, cabeceras: &[(&str, &str)]) -> Request<Body> {
    let mut p = Request::post(ruta).header("content-type", "application/json");
    for (n, v) in cabeceras {
        p = p.header(*n, *v);
    }
    p.body(Body::from(cuerpo.to_string())).unwrap()
}

fn get_con(ruta: &str, cabeceras: &[(&str, &str)]) -> Request<Body> {
    let mut p = Request::get(ruta);
    for (n, v) in cabeceras {
        p = p.header(*n, *v);
    }
    p.body(Body::empty()).unwrap()
}

/// Texto único por prueba (sirve como usuario: sólo letras, números y guion bajo).
fn unico(prefijo: &str) -> String {
    static N: AtomicU32 = AtomicU32::new(0);
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .subsec_nanos();
    format!(
        "{prefijo}_{}_{}_{}",
        std::process::id(),
        nanos,
        N.fetch_add(1, Ordering::Relaxed)
    )
}

/// Escuela, curso y avatar propios de una prueba.
struct Datos {
    pool: PgPool,
    escuela: i32,
    curso: i32,
    avatar: i32,
    avatares: Vec<i32>,
    admins: Vec<i32>,
}

impl Datos {
    async fn crear(app: &EstadoApp) -> Self {
        let pool = app.pool.clone();
        let nombre = unico("escuela");
        let escuela: i32 = sqlx::query_scalar(
            r#"INSERT INTO "Escuelas" ("Nombre", "Direccion", "Activa", "CreadaEn")
               VALUES ($1, 'Calle de prueba 123', TRUE, now()) RETURNING "Id""#,
        )
        .bind(&nombre)
        .fetch_one(&pool)
        .await
        .unwrap();
        let curso: i32 = sqlx::query_scalar(
            r#"INSERT INTO "Cursos" ("EscuelaId", "Nombre") VALUES ($1, '1°A') RETURNING "Id""#,
        )
        .bind(escuela)
        .fetch_one(&pool)
        .await
        .unwrap();
        let mut datos = Self {
            pool,
            escuela,
            curso,
            avatar: 0,
            avatares: vec![],
            admins: vec![],
        };
        datos.avatar = datos.avatar(true).await;
        datos
    }

    async fn avatar(&mut self, activo: bool) -> i32 {
        let id = sqlx::query_scalar(
            r#"INSERT INTO "Avatares" ("Nombre", "Clase", "Descripcion", "Clave", "NombresEtapas",
                                      "CostoDesbloqueo", "Activo")
               VALUES ($1, 'Prueba', 'Avatar de prueba', 'prueba', ARRAY['Uno','Dos'], 0, $2)
               RETURNING "Id""#,
        )
        .bind(unico("avatar"))
        .bind(activo)
        .fetch_one(&self.pool)
        .await
        .unwrap();
        self.avatares.push(id);
        id
    }

    async fn admin(&mut self, username: &str, clave: &str) -> i32 {
        let hash = bcrypt::hash(clave, 4).unwrap();
        let id: i32 = sqlx::query_scalar(
            r#"INSERT INTO "Administradores" ("Username", "PasswordHash", "Nombre")
               VALUES ($1, $2, 'Admin de prueba') RETURNING "Id""#,
        )
        .bind(username)
        .bind(hash)
        .fetch_one(&self.pool)
        .await
        .unwrap();
        self.admins.push(id);
        id
    }

    fn registro(&self, username: &str) -> Value {
        json!({
            "nombreCompleto": "  Ana Prueba  ",
            "username": username,
            "password": "secreta1",
            "escuelaId": self.escuela,
            "cursoId": self.curso,
            "turno": "Tarde",
            "avatarId": self.avatar,
        })
    }

    async fn limpiar(self) {
        let p = &self.pool;
        let q = |sql: &'static str| sqlx::query(sql);
        q(r#"DELETE FROM "Estudiantes" WHERE "EscuelaId" = $1"#)
            .bind(self.escuela)
            .execute(p)
            .await
            .unwrap();
        q(r#"DELETE FROM "Escuelas" WHERE "Id" = $1"#)
            .bind(self.escuela)
            .execute(p)
            .await
            .unwrap();
        q(r#"DELETE FROM "Avatares" WHERE "Id" = ANY($1)"#)
            .bind(&self.avatares)
            .execute(p)
            .await
            .unwrap();
        q(r#"DELETE FROM "Administradores" WHERE "Id" = ANY($1)"#)
            .bind(&self.admins)
            .execute(p)
            .await
            .unwrap();
    }
}

#[tokio::test]
async fn registro_y_login_de_alumno() {
    let estado = comun::estado().await;
    let datos = Datos::crear(&estado).await;
    let app = crear_router(estado.clone());
    let usuario = unico("Ana");

    let r = pedir(
        &app,
        post("/api/auth/register", datos.registro(&usuario), &[]),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK, "{:?}", r.json());
    let json = r.json();
    assert_eq!(json["rol"], "Estudiante");
    assert!(json["token"].as_str().unwrap().split('.').count() == 3);

    // Mismas claves que el EstudianteDto de C#
    let u = &json["usuario"];
    let mut claves: Vec<&str> = u.as_object().unwrap().keys().map(String::as_str).collect();
    claves.sort();
    assert_eq!(
        claves,
        [
            "avatarActivoId",
            "avatarBaseId",
            "curso",
            "cursoId",
            "escuela",
            "escuelaId",
            "id",
            "nombreCompleto",
            "rachaActual",
            "rachaMaxima",
            "temaPreferido",
            "totalReciclajes",
            "turno",
            "username",
            "vidasRacha",
            "xpBanco"
        ]
    );
    assert_eq!(u["username"], usuario.to_lowercase());
    assert_eq!(u["nombreCompleto"], "Ana Prueba");
    assert_eq!(u["turno"], "Tarde");
    assert_eq!(u["curso"], "1°A");
    assert_eq!(u["rachaActual"], 0);
    assert_eq!(u["avatarBaseId"], datos.avatar);
    assert_eq!(u["temaPreferido"], Value::Null);

    // En la base: usuario en minúsculas, hash $2a$ y el avatar en la colección como activo.
    let id = u["id"].as_i64().unwrap() as i32;
    let (hash, activo_id): (String, Option<i32>) = sqlx::query_as(
        r#"SELECT "PasswordHash", "AvatarActivoId" FROM "Estudiantes" WHERE "Id" = $1"#,
    )
    .bind(id)
    .fetch_one(&datos.pool)
    .await
    .unwrap();
    assert!(hash.starts_with("$2a$11$"));
    let (coleccion, nivel): (i32, i32) = sqlx::query_as(
        r#"SELECT "Id", "Nivel" FROM "EstudianteAvatares" WHERE "EstudianteId" = $1"#,
    )
    .bind(id)
    .fetch_one(&datos.pool)
    .await
    .unwrap();
    assert_eq!(activo_id, Some(coleccion));
    assert_eq!(nivel, 1);
    assert_eq!(u["avatarActivoId"], coleccion);

    // Login sin importar mayúsculas ni espacios
    let r = pedir(
        &app,
        post(
            "/api/auth/login",
            json!({ "username": format!("  {}  ", usuario.to_uppercase()), "password": "secreta1" }),
            &[],
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(r.json()["usuario"]["id"], id);

    // Contraseña incorrecta y usuario inexistente: mismo 401 y mismo mensaje
    for cuerpo in [
        json!({ "username": usuario, "password": "otra-clave" }),
        json!({ "username": "no_existe_nadie_asi", "password": "secreta1" }),
    ] {
        let r = pedir(&app, post("/api/auth/login", cuerpo, &[])).await;
        assert_eq!(r.estado, StatusCode::UNAUTHORIZED);
        assert_eq!(
            r.json(),
            json!({ "mensaje": "Usuario o contraseña incorrectos" })
        );
    }

    // Alumno suspendido: no puede entrar
    sqlx::query(r#"UPDATE "Estudiantes" SET "Activo" = FALSE WHERE "Id" = $1"#)
        .bind(id)
        .execute(&datos.pool)
        .await
        .unwrap();
    let r = pedir(
        &app,
        post(
            "/api/auth/login",
            json!({ "username": usuario, "password": "secreta1" }),
            &[],
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::UNAUTHORIZED);

    datos.limpiar().await;
}

#[tokio::test]
async fn registro_rechaza_usuario_repetido_escuela_y_avatar_invalidos() {
    let estado = comun::estado().await;
    let mut datos = Datos::crear(&estado).await;
    let app = crear_router(estado.clone());
    let usuario = unico("repetido");

    let r = pedir(
        &app,
        post("/api/auth/register", datos.registro(&usuario), &[]),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK);
    // mismo usuario con otras mayúsculas: también está en uso
    let r = pedir(
        &app,
        post(
            "/api/auth/register",
            datos.registro(&usuario.to_uppercase()),
            &[],
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::CONFLICT);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "Ese nombre de usuario ya está en uso" })
    );

    // curso que no es de esa escuela
    let mut cuerpo = datos.registro(&unico("otro"));
    cuerpo["escuelaId"] = json!(datos.escuela + 1_000_000);
    let r = pedir(&app, post("/api/auth/register", cuerpo, &[])).await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "La escuela o el curso no son válidos" })
    );

    // escuela desactivada
    sqlx::query(r#"UPDATE "Escuelas" SET "Activa" = FALSE WHERE "Id" = $1"#)
        .bind(datos.escuela)
        .execute(&datos.pool)
        .await
        .unwrap();
    let r = pedir(
        &app,
        post("/api/auth/register", datos.registro(&unico("otro")), &[]),
    )
    .await;
    assert_eq!(
        r.json(),
        json!({ "mensaje": "La escuela o el curso no son válidos" })
    );
    sqlx::query(r#"UPDATE "Escuelas" SET "Activa" = TRUE WHERE "Id" = $1"#)
        .bind(datos.escuela)
        .execute(&datos.pool)
        .await
        .unwrap();

    // avatar desactivado
    let inactivo = datos.avatar(false).await;
    let mut cuerpo = datos.registro(&unico("otro"));
    cuerpo["avatarId"] = json!(inactivo);
    let r = pedir(&app, post("/api/auth/register", cuerpo, &[])).await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "El avatar elegido no existe" })
    );

    datos.limpiar().await;
}

#[tokio::test]
async fn validacion_con_el_formato_de_aspnet() {
    let app = crear_router(comun::estado().await);

    let r = pedir(&app, post("/api/auth/register", json!({}), &[])).await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    let json = r.json();
    assert_eq!(json["title"], "One or more validation errors occurred.");
    assert_eq!(json["status"], 400);
    assert_eq!(
        json["errors"]["Username"][0],
        "The Username field is required."
    );
    assert_eq!(
        json["errors"]["NombreCompleto"][0],
        "The NombreCompleto field is required."
    );
    assert_eq!(
        json["errors"]["Password"][0],
        "The Password field is required."
    );

    let cuerpo = json!({ "nombreCompleto": "Ana", "username": "ana pérez", "password": "123" });
    let json = pedir(&app, post("/api/auth/register", cuerpo, &[]))
        .await
        .json();
    assert_eq!(
        json["errors"]["Username"],
        json!(["El usuario sólo puede tener letras, números, punto y guion bajo"])
    );
    assert_eq!(
        json["errors"]["Password"],
        json!([
            "The field Password must be a string with a minimum length of 6 and a maximum length of 100."
        ])
    );

    // login con usuario en blanco o null
    let json = pedir(
        &app,
        post(
            "/api/auth/login",
            json!({ "username": "   ", "password": null }),
            &[],
        ),
    )
    .await
    .json();
    assert_eq!(
        json["errors"]["Username"],
        json!(["The Username field is required."])
    );
    assert_eq!(
        json["errors"]["Password"],
        json!(["The Password field is required."])
    );

    // turno inválido o JSON roto: 400 con `errors`
    let r = pedir(
        &app,
        post("/api/auth/register", json!({ "turno": "Noche" }), &[]),
    )
    .await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert!(r.json()["errors"].is_object());
    let roto = Request::post("/api/auth/login")
        .header("content-type", "application/json")
        .body(Body::from("{ roto"))
        .unwrap();
    assert_eq!(pedir(&app, roto).await.estado, StatusCode::BAD_REQUEST);

    // sin Content-Type JSON: 415
    let sin_tipo = Request::post("/api/auth/login")
        .body(Body::from("{}"))
        .unwrap();
    assert_eq!(
        pedir(&app, sin_tipo).await.estado,
        StatusCode::UNSUPPORTED_MEDIA_TYPE
    );
}

#[tokio::test]
async fn sesion_del_panel_con_cookie() {
    let estado = comun::estado().await;
    let mut datos = Datos::crear(&estado).await;
    let app = crear_router(estado.clone());
    let usuario = unico("Admin");
    let id = datos.admin(&usuario, "clave-admin").await;

    // El usuario del admin distingue mayúsculas (igual que en C#)
    let r = pedir(
        &app,
        post(
            "/api/auth/admin/login",
            json!({ "username": usuario.to_lowercase(), "password": "clave-admin" }),
            &[],
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::UNAUTHORIZED);

    let r = pedir(
        &app,
        post(
            "/api/auth/admin/login",
            json!({ "username": format!(" {usuario} "), "password": "clave-admin" }),
            &[],
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(
        r.json(),
        json!({ "token": "", "rol": "Admin", "usuario": { "id": id, "username": usuario, "nombre": "Admin de prueba" } })
    );
    let cookie = r.cookies().pop().unwrap();
    assert!(cookie.starts_with("resi_admin="), "{cookie}");
    assert!(cookie.contains("httponly") && cookie.contains("samesite=strict"));
    assert!(cookie.contains("max-age=28800") && !cookie.contains("secure"));
    let token = cookie
        .trim_start_matches("resi_admin=")
        .split(';')
        .next()
        .unwrap()
        .to_string();

    // Por HTTPS (detrás del proxy) la cookie es __Host- y Secure
    let r = pedir(
        &app,
        post(
            "/api/auth/admin/login",
            json!({ "username": usuario, "password": "clave-admin" }),
            &[("x-forwarded-proto", "https")],
        ),
    )
    .await;
    let segura = r.cookies().pop().unwrap();
    assert!(segura.starts_with("__Host-resi_admin=") && segura.contains("; secure"));

    // Sesión abierta
    let con_cookie = format!("resi_admin={token}");
    let r = pedir(
        &app,
        get_con("/api/auth/admin/sesion", &[("cookie", &con_cookie)]),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(
        r.json(),
        json!({ "id": id, "username": usuario, "nombre": "Admin de prueba" })
    );
    // también con la cookie segura o con Bearer
    let r = pedir(
        &app,
        get_con(
            "/api/auth/admin/sesion",
            &[("cookie", &format!("__Host-resi_admin={token}"))],
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK);

    // Sin sesión: 401 sin cuerpo con WWW-Authenticate (como [Authorize] de ASP.NET)
    let r = pedir(&app, get_con("/api/auth/admin/sesion", &[])).await;
    assert_eq!(r.estado, StatusCode::UNAUTHORIZED);
    assert!(r.cuerpo.is_empty());
    assert_eq!(r.cabeceras["www-authenticate"], "Bearer");
    // Token adulterado: igual que sin sesión
    let r = pedir(
        &app,
        get_con(
            "/api/auth/admin/sesion",
            &[("cookie", &format!("resi_admin={token}x"))],
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::UNAUTHORIZED);

    // Token de alumno: 403 sin cuerpo
    let alumno = unico("alumno");
    let r = pedir(
        &app,
        post("/api/auth/register", datos.registro(&alumno), &[]),
    )
    .await;
    let token_alumno = r.json()["token"].as_str().unwrap().to_string();
    let r = pedir(
        &app,
        get_con(
            "/api/auth/admin/sesion",
            &[("authorization", &format!("Bearer {token_alumno}"))],
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::FORBIDDEN);
    assert!(r.cuerpo.is_empty());

    // Cerrar sesión: 204 y se borran las dos cookies
    let r = pedir(
        &app,
        post(
            "/api/auth/admin/logout",
            json!({}),
            &[("cookie", &con_cookie), ("x-resi-csrf", "1")],
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::NO_CONTENT);
    let borradas = r.cookies();
    assert_eq!(borradas.len(), 2);
    assert!(
        borradas
            .iter()
            .any(|c| c.starts_with("__Host-resi_admin=;"))
    );
    assert!(borradas.iter().any(|c| c.starts_with("resi_admin=;")));

    // Si borran al admin, la sesión deja de valer y se borra la cookie
    sqlx::query(r#"DELETE FROM "Administradores" WHERE "Id" = $1"#)
        .bind(id)
        .execute(&datos.pool)
        .await
        .unwrap();
    let r = pedir(
        &app,
        get_con("/api/auth/admin/sesion", &[("cookie", &con_cookie)]),
    )
    .await;
    assert_eq!(r.estado, StatusCode::UNAUTHORIZED);
    assert_eq!(r.json(), json!({ "mensaje": "La sesión no es válida" }));
    assert_eq!(r.cookies().len(), 2);

    datos.limpiar().await;
}

#[tokio::test]
async fn anti_csrf_en_pedidos_con_cookie() {
    let app = crear_router(comun::estado().await);
    let cookie = ("cookie", "resi_admin=cualquier-cosa");

    let r = pedir(&app, post("/api/auth/admin/logout", json!({}), &[cookie])).await;
    assert_eq!(r.estado, StatusCode::FORBIDDEN);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "Pedido bloqueado por seguridad (falta la cabecera anti-CSRF)." })
    );
    // con la cabecera, o sin cookie, o con Authorization (la cookie se ignora): pasa
    for cabeceras in [
        vec![cookie, ("x-resi-csrf", "1")],
        vec![],
        vec![cookie, ("authorization", "Bearer x")],
    ] {
        let r = pedir(&app, post("/api/auth/admin/logout", json!({}), &cabeceras)).await;
        assert_eq!(r.estado, StatusCode::NO_CONTENT);
    }
    // un GET con cookie no necesita la cabecera
    let r = pedir(&app, get_con("/api/health", &[cookie])).await;
    assert_eq!(r.estado, StatusCode::OK);
}

#[tokio::test]
async fn limite_de_acceso_por_ip() {
    let app = crear_router(comun::estado().await);
    let ip = |n: &str| ("x-forwarded-for", n.to_string());

    // Cuerpos inválidos: responden rápido (sin BCrypt) pero cuentan igual para el límite.
    for _ in 0..30 {
        let (n, v) = ip("198.51.100.1");
        let r = pedir(&app, post("/api/auth/login", json!({}), &[(n, &v)])).await;
        assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    }
    let r = pedir(
        &app,
        post(
            "/api/auth/login",
            json!({}),
            &[("x-forwarded-for", "198.51.100.1")],
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "Demasiados intentos seguidos. Esperá un momento y probá de nuevo." })
    );
    // el límite es por IP: otra IP sigue pudiendo
    let r = pedir(
        &app,
        post(
            "/api/auth/register",
            json!({}),
            &[("x-forwarded-for", "198.51.100.2")],
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn limite_general_y_rutas_sin_limite() {
    let app = crear_router(comun::estado().await);
    let ip = [("x-forwarded-for", "198.51.100.50")];
    for _ in 0..120 {
        assert_eq!(
            pedir(&app, get_con("/api/health", &ip)).await.estado,
            StatusCode::OK
        );
    }
    assert_eq!(
        pedir(&app, get_con("/api/health", &ip)).await.estado,
        StatusCode::TOO_MANY_REQUESTS
    );
    // /api/auth/admin/sesion no tiene límite (como [DisableRateLimiting])
    for _ in 0..130 {
        assert_eq!(
            pedir(&app, get_con("/api/auth/admin/sesion", &ip))
                .await
                .estado,
            StatusCode::UNAUTHORIZED
        );
    }
}

#[tokio::test]
async fn extractor_de_alumno_distingue_roles() {
    let estado = comun::estado().await;
    let app = Router::new()
        .route(
            "/solo-alumnos",
            get(|AuthEstudiante(s): AuthEstudiante| async move { s.username }),
        )
        .layer(axum::middleware::from_fn_with_state(
            estado.clone(),
            autenticar,
        ))
        .with_state(estado.clone());
    let token =
        |rol| resi_api::services::tokens::crear(&estado.config, 1, "ana", rol, None).unwrap();
    let bearer = |t: String| format!("Bearer {t}");

    let r = pedir(&app, get_con("/solo-alumnos", &[])).await;
    assert_eq!(r.estado, StatusCode::UNAUTHORIZED);
    let t = bearer(token(resi_api::models::Rol::Estudiante));
    let r = pedir(&app, get_con("/solo-alumnos", &[("authorization", &t)])).await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(r.cuerpo, b"ana");
    let t = bearer(token(resi_api::models::Rol::Admin));
    let r = pedir(&app, get_con("/solo-alumnos", &[("authorization", &t)])).await;
    assert_eq!(r.estado, StatusCode::FORBIDDEN);
}
