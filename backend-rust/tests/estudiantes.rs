//! Pruebas de /api/me: perfil, pantalla de inicio (dashboard), token push y tema.
//! Cada prueba crea su propia escuela, curso, avatar, alumno, recreos y entregas en la base local y
//! los borra al terminar.

mod comun;

use axum::http::StatusCode;
use chrono::{DateTime, Datelike, Duration, NaiveDateTime, Utc};
use comun::{get_con, pedir, put, unico};
use resi_api::models::Rol;
use resi_api::repositories::recreos as repo_recreos;
use resi_api::services::{estudiantes, recreos, tokens};
use resi_api::utils::fecha;
use resi_api::{EstadoApp, crear_router};
use serde_json::{Value, json};
use sqlx::PgPool;

/// Un alumno con su escuela, curso, avatar (en nivel 5) y token de sesión.
struct Alumno {
    pool: PgPool,
    escuela: i32,
    avatar: i32,
    id: i32,
    coleccion: i32,
    username: String,
    token: String,
}

impl Alumno {
    async fn crear(app: &EstadoApp) -> Self {
        let pool = app.pool.clone();
        let escuela: i32 = sqlx::query_scalar(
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
        .bind(escuela)
        .fetch_one(&pool)
        .await
        .unwrap();
        // sólo dos nombres de etapa: las etapas 3 y 4 se llaman "Etapa 3" y "Etapa 4"
        let avatar: i32 = sqlx::query_scalar(
            r#"INSERT INTO "Avatares" ("Nombre", "Clase", "Descripcion", "Clave", "NombresEtapas",
                                      "CostoDesbloqueo", "Activo")
               VALUES ($1, 'Verdura', 'Avatar de prueba', 'tomate', ARRAY['Semilla','Brote'], 500, TRUE)
               RETURNING "Id""#,
        )
        .bind(unico("avatar"))
        .fetch_one(&pool)
        .await
        .unwrap();
        let username = unico("beto");
        let hoy = fecha::hoy_local(app.config.zona);
        let id: i32 = sqlx::query_scalar(
            r#"INSERT INTO "Estudiantes"
                 ("NombreCompleto", "Username", "PasswordHash", "EscuelaId", "CursoId", "Turno",
                  "XpBanco", "TotalReciclajes", "RachaActual", "RachaMaxima", "UltimoDiaRacha",
                  "VidasRacha", "AvatarBaseId", "AvatarActivoId", "ExpoPushToken", "TemaPreferido",
                  "Activo", "CreadoEn")
               VALUES ('Beto Prueba', $1, 'sin-clave', $2, $3, 'Manana', 120, 7, 4, 9, $4, 1, $5,
                       NULL, NULL, NULL, TRUE, now())
               RETURNING "Id""#,
        )
        .bind(&username)
        .bind(escuela)
        .bind(curso)
        .bind(hoy)
        .bind(avatar)
        .fetch_one(&pool)
        .await
        .unwrap();
        let coleccion: i32 = sqlx::query_scalar(
            r#"INSERT INTO "EstudianteAvatares"
                 ("EstudianteId", "AvatarId", "Nivel", "XpEnNivel", "XpTotalInvertida", "DesbloqueadoEn")
               VALUES ($1, $2, 5, 20, 800, now()) RETURNING "Id""#,
        )
        .bind(id)
        .bind(avatar)
        .fetch_one(&pool)
        .await
        .unwrap();
        sqlx::query(r#"UPDATE "Estudiantes" SET "AvatarActivoId" = $1 WHERE "Id" = $2"#)
            .bind(coleccion)
            .bind(id)
            .execute(&pool)
            .await
            .unwrap();
        let token = tokens::crear(&app.config, id, &username, Rol::Estudiante, None).unwrap();
        Self {
            pool,
            escuela,
            avatar,
            id,
            coleccion,
            username,
            token: format!("Bearer {token}"),
        }
    }

    fn auth(&self) -> [(&str, &str); 1] {
        [("authorization", self.token.as_str())]
    }

    async fn entrega(
        &self,
        estado: &str,
        canje: Option<DateTime<Utc>>,
        expira: Option<DateTime<Utc>>,
    ) {
        sqlx::query(
            r#"INSERT INTO "Entregas" ("EstudianteId", "EscuelaId", "FechaHora", "Estado",
                                      "FechaCanje", "ExpiraEn", "XpOtorgada")
               VALUES ($1, $2, now(), $3, $4, $5, 0)"#,
        )
        .bind(self.id)
        .bind(self.escuela)
        .bind(estado)
        .bind(canje)
        .bind(expira)
        .execute(&self.pool)
        .await
        .unwrap();
    }

    async fn recreo(
        &self,
        nombre: &str,
        turno: &str,
        modalidad: &str,
        horas: (&str, &str),
        activo: bool,
    ) {
        sqlx::query(
            r#"INSERT INTO "Recreos" ("EscuelaId", "Nombre", "Turno", "Modalidad", "HoraInicio",
                                     "HoraFin", "DiasSemana", "Activo")
               VALUES ($1, $2, $3, $4, $5::time, $6::time, ARRAY[0,1,2,3,4,5,6], $7)"#,
        )
        .bind(self.escuela)
        .bind(nombre)
        .bind(turno)
        .bind(modalidad)
        .bind(horas.0)
        .bind(horas.1)
        .bind(activo)
        .execute(&self.pool)
        .await
        .unwrap();
    }

    async fn limpiar(self) {
        let p = &self.pool;
        sqlx::query(r#"DELETE FROM "Entregas" WHERE "EscuelaId" = $1"#)
            .bind(self.escuela)
            .execute(p)
            .await
            .unwrap();
        sqlx::query(r#"DELETE FROM "Estudiantes" WHERE "EscuelaId" = $1"#)
            .bind(self.escuela)
            .execute(p)
            .await
            .unwrap();
        sqlx::query(r#"DELETE FROM "Escuelas" WHERE "Id" = $1"#)
            .bind(self.escuela)
            .execute(p)
            .await
            .unwrap();
        sqlx::query(r#"DELETE FROM "Avatares" WHERE "Id" = $1"#)
            .bind(self.avatar)
            .execute(p)
            .await
            .unwrap();
    }
}

fn claves(v: &Value) -> Vec<&str> {
    v.as_object().unwrap().keys().map(String::as_str).collect()
}

#[tokio::test]
async fn sin_sesion_401_y_con_sesion_de_admin_403_sin_cuerpo() {
    let estado = comun::estado().await;
    let app = crear_router(estado.clone());
    let admin = tokens::crear(&estado.config, 1, "admin", Rol::Admin, None).unwrap();
    let admin = format!("Bearer {admin}");

    for (metodo, ruta) in [
        ("GET", "/api/me"),
        ("GET", "/api/me/dashboard"),
        ("PUT", "/api/me/push-token"),
        ("PUT", "/api/me/tema"),
    ] {
        let pedido = |cabeceras: &[(&str, &str)]| match metodo {
            // cuerpo inválido a propósito: sin sesión no se llega a leerlo
            "PUT" => put(ruta, json!({ "tema": "azul" }), cabeceras),
            _ => get_con(ruta, cabeceras),
        };
        let r = pedir(&app, pedido(&[])).await;
        assert_eq!(r.estado, StatusCode::UNAUTHORIZED, "{ruta}");
        assert!(r.cuerpo.is_empty());
        assert_eq!(r.cabeceras["www-authenticate"], "Bearer");

        // con un token que no sirve, ASP.NET lo dice en WWW-Authenticate
        let r = pedir(&app, pedido(&[("authorization", "Bearer token-falso")])).await;
        assert_eq!(r.estado, StatusCode::UNAUTHORIZED, "{ruta}");
        assert!(r.cuerpo.is_empty());
        assert_eq!(
            r.cabeceras["www-authenticate"],
            r#"Bearer error="invalid_token""#
        );

        let r = pedir(&app, pedido(&[("authorization", &admin)])).await;
        assert_eq!(r.estado, StatusCode::FORBIDDEN, "{ruta}");
        assert!(r.cuerpo.is_empty());
    }
}

#[tokio::test]
async fn perfil_del_alumno() {
    let estado = comun::estado().await;
    let alumno = Alumno::crear(&estado).await;
    let app = crear_router(estado.clone());

    let r = pedir(&app, get_con("/api/me", &alumno.auth())).await;
    assert_eq!(r.estado, StatusCode::OK);
    let u = r.json();
    assert_eq!(
        claves(&u),
        [
            "id",
            "nombreCompleto",
            "username",
            "escuelaId",
            "escuela",
            "cursoId",
            "curso",
            "turno",
            "xpBanco",
            "totalReciclajes",
            "rachaActual",
            "rachaMaxima",
            "vidasRacha",
            "avatarBaseId",
            "avatarActivoId",
            "temaPreferido"
        ]
    );
    assert_eq!(u["id"], alumno.id);
    assert_eq!(u["username"], alumno.username);
    assert_eq!(u["curso"], "4° 2°");
    assert_eq!(u["turno"], "Manana");
    assert_eq!(
        (u["xpBanco"].clone(), u["totalReciclajes"].clone()),
        (json!(120), json!(7))
    );
    assert_eq!(u["rachaActual"], 4); // el último día de racha es hoy: sigue vigente
    assert_eq!(u["avatarActivoId"], alumno.coleccion);
    assert_eq!(u["temaPreferido"], Value::Null);

    alumno.limpiar().await;
}

#[tokio::test]
async fn dashboard_con_avatar_canjes_pendientes_y_recreos() {
    let estado = comun::estado().await;
    let alumno = Alumno::crear(&estado).await;
    let app = crear_router(estado.clone());
    let zona = estado.config.zona;

    // Entregas: canje ahora y el lunes de esta semana, uno de la semana pasada (no cuenta), una pendiente
    // vigente, una vencida y una rechazada.
    let ahora = Utc::now();
    let ahora_local = fecha::ahora_local(zona);
    let lunes = estudiantes::inicio_de_semana_utc(ahora_local, zona);
    alumno.entrega("Canjeado", Some(ahora), None).await;
    alumno
        .entrega("Canjeado", Some(lunes + Duration::hours(12)), None)
        .await;
    alumno
        .entrega("Canjeado", Some(lunes - Duration::hours(1)), None)
        .await;
    alumno
        .entrega("Pendiente", None, Some(ahora + Duration::minutes(30)))
        .await;
    alumno
        .entrega("Pendiente", None, Some(ahora - Duration::minutes(1)))
        .await;
    alumno.entrega("Rechazado", None, None).await;

    // Recreos de todos los días: dos del turno del alumno, uno de la tarde y uno inactivo (no cuentan).
    alumno
        .recreo(
            "Primer recreo",
            "Manana",
            "Normal",
            ("10:00", "10:15"),
            true,
        )
        .await;
    alumno
        .recreo("Taller", "Manana", "Taller", ("15:00", "15:30"), true)
        .await;
    alumno
        .recreo("De la tarde", "Tarde", "Normal", ("17:00", "17:15"), true)
        .await;
    alumno
        .recreo("Suspendido", "Manana", "Normal", ("11:00", "11:15"), false)
        .await;

    let r = pedir(&app, get_con("/api/me/dashboard", &alumno.auth())).await;
    assert_eq!(
        r.estado,
        StatusCode::OK,
        "{:?}",
        String::from_utf8_lossy(&r.cuerpo)
    );
    let d = r.json();
    assert_eq!(
        claves(&d),
        [
            "estudiante",
            "avatarActivo",
            "hoy",
            "semanaActual",
            "pendientesDeCanje",
            "recreo"
        ]
    );
    assert_eq!(d["estudiante"]["id"], alumno.id);
    assert_eq!(d["pendientesDeCanje"], 1);

    // Semana: el lunes y hoy (si es día hábil). Hoy: el canje de ahora (y el del lunes si hoy es lunes).
    let dia_hoy = ahora_local.weekday().num_days_from_monday() as usize;
    let mut semana = [false; 5];
    semana[0] = true;
    if dia_hoy < 5 {
        semana[dia_hoy] = true;
    }
    assert_eq!(d["semanaActual"], json!(semana));
    let hoy = &d["hoy"];
    assert_eq!(
        claves(hoy),
        [
            "recreosTranscurridos",
            "recreosHoy",
            "residuosHoy",
            "metaDiaria"
        ]
    );
    assert_eq!(hoy["residuosHoy"], if dia_hoy == 0 { 2 } else { 1 });
    assert_eq!(hoy["metaDiaria"], estado.config.meta_diaria_residuos);

    // Avatar activo en nivel 5: etapa 3, sin nombre propio para las etapas 3 y 4.
    let av = &d["avatarActivo"];
    assert_eq!(
        claves(av),
        [
            "id",
            "avatar",
            "nivel",
            "etapa",
            "nombreEtapa",
            "proximaEtapa",
            "xpEnNivel",
            "xpParaSiguiente",
            "xpTotalInvertida",
            "completo",
            "esBase",
            "esActivo"
        ]
    );
    assert_eq!(av["id"], alumno.coleccion);
    assert_eq!(av["avatar"]["id"], alumno.avatar);
    assert_eq!(av["avatar"]["nombresEtapas"], json!(["Semilla", "Brote"]));
    assert_eq!(
        (av["nivel"].clone(), av["etapa"].clone()),
        (json!(5), json!(3))
    );
    assert_eq!(av["nombreEtapa"], "Etapa 3");
    assert_eq!(av["proximaEtapa"], "Etapa 4");
    assert_eq!(av["xpEnNivel"], 20);
    assert_eq!(av["xpParaSiguiente"], 300);
    assert_eq!(av["xpTotalInvertida"], 800);
    assert_eq!(av["completo"], false);
    assert_eq!(
        (av["esBase"].clone(), av["esActivo"].clone()),
        (json!(true), json!(true))
    );

    // Recreo: el mismo cálculo que la regla, a la hora que informa el servidor.
    let recreo = &d["recreo"];
    let hora_servidor = NaiveDateTime::parse_from_str(
        recreo["horaServidor"].as_str().unwrap(),
        "%Y-%m-%dT%H:%M:%S%.f",
    )
    .unwrap();
    let lista = repo_recreos::activos_de(&alumno.pool, alumno.escuela, "Manana")
        .await
        .unwrap();
    assert_eq!(lista.len(), 2);
    let esperado = recreos::calcular(&lista, hora_servidor);
    assert_eq!(recreo, &serde_json::to_value(&esperado).unwrap());
    assert_eq!(recreo["recreosHoy"], 2);
    assert_eq!(hoy["recreosHoy"], recreo["recreosHoy"]);
    assert_eq!(
        hoy["recreosTranscurridos"],
        recreo["recreosTranscurridosHoy"]
    );
    assert!(
        recreo["proximo"].is_object(),
        "con recreos todos los días siempre hay próximo"
    );

    // Sin avatar activo: null.
    sqlx::query(r#"UPDATE "Estudiantes" SET "AvatarActivoId" = NULL WHERE "Id" = $1"#)
        .bind(alumno.id)
        .execute(&alumno.pool)
        .await
        .unwrap();
    let r = pedir(&app, get_con("/api/me/dashboard", &alumno.auth())).await;
    assert_eq!(r.json()["avatarActivo"], Value::Null);

    alumno.limpiar().await;
}

#[tokio::test]
async fn guarda_tema_y_push_token_con_validacion() {
    let estado = comun::estado().await;
    let alumno = Alumno::crear(&estado).await;
    let app = crear_router(estado.clone());
    let regex = "The field Tema must match the regular expression '^(claro|oscuro|sistema)$'.";

    for (cuerpo, errores) in [
        (json!({ "tema": "azul" }), json!({ "Tema": [regex] })),
        (json!({ "tema": "Oscuro" }), json!({ "Tema": [regex] })),
        (
            json!({}),
            json!({ "Tema": ["The Tema field is required."] }),
        ),
        (
            json!({ "tema": null }),
            json!({ "Tema": ["The Tema field is required."] }),
        ),
    ] {
        let r = pedir(&app, put("/api/me/tema", cuerpo.clone(), &alumno.auth())).await;
        assert_eq!(r.estado, StatusCode::BAD_REQUEST, "{cuerpo}");
        let json = r.json();
        assert_eq!(json["title"], "One or more validation errors occurred.");
        assert_eq!(json["errors"], errores, "{cuerpo}");
    }

    let r = pedir(
        &app,
        put("/api/me/tema", json!({ "tema": "oscuro" }), &alumno.auth()),
    )
    .await;
    assert_eq!(r.estado, StatusCode::NO_CONTENT);
    assert!(r.cuerpo.is_empty());
    let r = pedir(&app, get_con("/api/me", &alumno.auth())).await;
    assert_eq!(r.json()["temaPreferido"], "oscuro");

    let r = pedir(
        &app,
        put(
            "/api/me/push-token",
            json!({ "token": "  " }),
            &alumno.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json()["errors"],
        json!({ "Token": ["The Token field is required."] })
    );
    let token = "ExponentPushToken[prueba-123]";
    let r = pedir(
        &app,
        put(
            "/api/me/push-token",
            json!({ "token": token }),
            &alumno.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::NO_CONTENT);
    let guardado: Option<String> =
        sqlx::query_scalar(r#"SELECT "ExpoPushToken" FROM "Estudiantes" WHERE "Id" = $1"#)
            .bind(alumno.id)
            .fetch_one(&alumno.pool)
            .await
            .unwrap();
    assert_eq!(guardado.as_deref(), Some(token));

    alumno.limpiar().await;
}

#[tokio::test]
async fn token_vigente_de_un_alumno_borrado_es_error_500() {
    let estado = comun::estado().await;
    let alumno = Alumno::crear(&estado).await;
    let app = crear_router(estado.clone());
    sqlx::query(r#"DELETE FROM "Estudiantes" WHERE "Id" = $1"#)
        .bind(alumno.id)
        .execute(&alumno.pool)
        .await
        .unwrap();

    for pedido in [
        get_con("/api/me", &alumno.auth()),
        get_con("/api/me/dashboard", &alumno.auth()),
        put("/api/me/tema", json!({ "tema": "claro" }), &alumno.auth()),
        put(
            "/api/me/push-token",
            json!({ "token": "x" }),
            &alumno.auth(),
        ),
    ] {
        let r = pedir(&app, pedido).await;
        assert_eq!(r.estado, StatusCode::INTERNAL_SERVER_ERROR);
        assert!(!String::from_utf8_lossy(&r.cuerpo).contains("no existe"));
    }

    alumno.limpiar().await;
}

#[tokio::test]
async fn sin_sesion_no_consume_el_limite_y_con_sesion_hay_limite_por_alumno() {
    let estado = comun::estado().await;
    let alumno = Alumno::crear(&estado).await;
    let app = crear_router(estado.clone());
    let ip = ("x-forwarded-for", "198.51.100.77");

    // Sin sesión siempre es 401 (nunca 429): la autorización va antes que el límite.
    for _ in 0..125 {
        let r = pedir(&app, get_con("/api/me", &[ip])).await;
        assert_eq!(r.estado, StatusCode::UNAUTHORIZED);
    }
    // ...y esa IP sigue teniendo su cupo en las rutas públicas.
    let r = pedir(&app, get_con("/api/public/avatares", &[ip])).await;
    assert_eq!(r.estado, StatusCode::OK);

    // Con sesión: 120 por minuto por alumno.
    let auth = alumno.auth();
    for _ in 0..120 {
        assert_eq!(
            pedir(&app, get_con("/api/me", &auth)).await.estado,
            StatusCode::OK
        );
    }
    let r = pedir(&app, get_con("/api/me", &auth)).await;
    assert_eq!(r.estado, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "Demasiados intentos seguidos. Esperá un momento y probá de nuevo." })
    );

    alumno.limpiar().await;
}
