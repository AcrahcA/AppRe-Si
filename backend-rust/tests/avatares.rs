//! Pruebas de /api/avatares: colección, invertir XP del banco, elegir el activo, desbloquear, pedidos
//! simultáneos y ruteo. Cada prueba crea su escuela, avatares y alumnos en la base local y borra todo
//! al terminar.

mod comun;

use axum::Router;
use axum::http::StatusCode;
use comun::{get_con, pedir, post, unico};
use resi_api::models::Rol;
use resi_api::services::tokens;
use resi_api::{EstadoApp, crear_router};
use serde_json::{Value, json};
use sqlx::PgPool;

/// Una escuela con dos avatares de prueba (el base del alumno y otro que cuesta 500) y un alumno que
/// tiene el base en su colección, como activo.
struct Escuela {
    pool: PgPool,
    estado: EstadoApp,
    id: i32,
    curso: i32,
    base: i32,
    otro: i32,
    inactivo: i32,
    alumno: i32,
    /// Fila de la colección con el avatar base.
    coleccion: i32,
    token: String,
}

impl Escuela {
    async fn crear(xp_banco: i32) -> Self {
        let estado = comun::estado().await;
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
        let avatar = |costo: i32, activo: bool| {
            let pool = pool.clone();
            async move {
                sqlx::query_scalar::<_, i32>(
                    r#"INSERT INTO "Avatares" ("Nombre", "Clase", "Descripcion", "Clave",
                                              "NombresEtapas", "CostoDesbloqueo", "Activo")
                       VALUES ($1, 'Verdura', 'Avatar de prueba', 'tomate',
                               ARRAY['Semilla', 'Brote'], $2, $3)
                       RETURNING "Id""#,
                )
                .bind(unico("avatar"))
                .bind(costo)
                .bind(activo)
                .fetch_one(&pool)
                .await
                .unwrap()
            }
        };
        let base = avatar(0, true).await;
        let otro = avatar(500, true).await;
        let inactivo = avatar(10, false).await;
        let mut escuela = Self {
            pool,
            estado,
            id,
            curso,
            base,
            otro,
            inactivo,
            alumno: 0,
            coleccion: 0,
            token: String::new(),
        };
        (escuela.alumno, escuela.coleccion, escuela.token) = escuela.otro_alumno(xp_banco).await;
        escuela
    }

    /// Un alumno de la escuela con el avatar base en la colección (activo) y `xp_banco` en el banco.
    async fn otro_alumno(&self, xp_banco: i32) -> (i32, i32, String) {
        let username = unico("alumno");
        let id: i32 = sqlx::query_scalar(
            r#"INSERT INTO "Estudiantes"
                 ("NombreCompleto", "Username", "PasswordHash", "EscuelaId", "CursoId", "Turno",
                  "XpBanco", "TotalReciclajes", "RachaActual", "RachaMaxima", "VidasRacha",
                  "AvatarBaseId", "Activo", "CreadoEn")
               VALUES ('Alumno Prueba', $1, 'sin-clave', $2, $3, 'Manana', $4, 0, 0, 0, 0, $5,
                       TRUE, now())
               RETURNING "Id""#,
        )
        .bind(&username)
        .bind(self.id)
        .bind(self.curso)
        .bind(xp_banco)
        .bind(self.base)
        .fetch_one(&self.pool)
        .await
        .unwrap();
        let coleccion = self.dar_avatar(id, self.base, 1, 0).await;
        sqlx::query(r#"UPDATE "Estudiantes" SET "AvatarActivoId" = $1 WHERE "Id" = $2"#)
            .bind(coleccion)
            .bind(id)
            .execute(&self.pool)
            .await
            .unwrap();
        let token =
            tokens::crear(&self.estado.config, id, &username, Rol::Estudiante, None).unwrap();
        (id, coleccion, format!("Bearer {token}"))
    }

    async fn dar_avatar(&self, alumno: i32, avatar: i32, nivel: i32, xp_en_nivel: i32) -> i32 {
        sqlx::query_scalar(
            r#"INSERT INTO "EstudianteAvatares"
                 ("EstudianteId", "AvatarId", "Nivel", "XpEnNivel", "XpTotalInvertida", "DesbloqueadoEn")
               VALUES ($1, $2, $3, $4, 0, now()) RETURNING "Id""#,
        )
        .bind(alumno)
        .bind(avatar)
        .bind(nivel)
        .bind(xp_en_nivel)
        .fetch_one(&self.pool)
        .await
        .unwrap()
    }

    fn app(&self) -> Router {
        crear_router(self.estado.clone())
    }

    fn auth(&self) -> [(&str, &str); 1] {
        [("authorization", self.token.as_str())]
    }

    async fn xp_banco(&self, alumno: i32) -> i32 {
        sqlx::query_scalar(r#"SELECT "XpBanco" FROM "Estudiantes" WHERE "Id" = $1"#)
            .bind(alumno)
            .fetch_one(&self.pool)
            .await
            .unwrap()
    }

    async fn limpiar(self) {
        let p = &self.pool;
        // La colección se borra en cascada con los alumnos.
        for consulta in [
            r#"DELETE FROM "Estudiantes" WHERE "EscuelaId" = $1"#,
            r#"DELETE FROM "Cursos" WHERE "EscuelaId" = $1"#,
            r#"DELETE FROM "Escuelas" WHERE "Id" = $1"#,
        ] {
            sqlx::query(consulta)
                .bind(self.id)
                .execute(p)
                .await
                .unwrap();
        }
        sqlx::query(r#"DELETE FROM "Avatares" WHERE "Id" = ANY($1)"#)
            .bind(vec![self.base, self.otro, self.inactivo])
            .execute(p)
            .await
            .unwrap();
    }
}

fn ids(lista: &Value) -> Vec<i64> {
    lista
        .as_array()
        .unwrap()
        .iter()
        .map(|a| a["id"].as_i64().unwrap())
        .collect()
}

#[tokio::test]
async fn sin_sesion_401_y_con_sesion_de_admin_403_sin_cuerpo() {
    let estado = comun::estado().await;
    let app = crear_router(estado.clone());
    let admin = tokens::crear(&estado.config, 1, "admin", Rol::Admin, None).unwrap();
    let admin = format!("Bearer {admin}");

    for (metodo, ruta) in [
        ("GET", "/api/avatares"),
        ("POST", "/api/avatares/1/invertir"),
        ("POST", "/api/avatares/1/activar"),
        ("POST", "/api/avatares/desbloquear/1"),
    ] {
        let pedido = |cabeceras: &[(&str, &str)]| match metodo {
            // cuerpo inválido a propósito: sin sesión no se llega a leerlo
            "POST" => post(ruta, json!({ "xp": 0 }), cabeceras),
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
    // `{id:int}` y `{avatarId:int}`: si no es un número, la ruta no existe (también con otro método)
    for (metodo, ruta) in [
        ("POST", "/api/avatares/abc/invertir"),
        ("POST", "/api/avatares/1.5/activar"),
        ("POST", "/api/avatares/desbloquear/invertir"),
        ("POST", "/api/avatares/desbloquear/abc"),
        ("POST", "/api/avatares/desbloquear/99999999999"),
        ("POST", "/api/avatares/desbloquear/1/2"),
    ] {
        let pedido = axum::http::Request::builder()
            .method(metodo)
            .uri(ruta)
            .body(axum::body::Body::empty())
            .unwrap();
        let r = pedir(&app, pedido).await;
        assert_eq!(r.estado, StatusCode::NOT_FOUND, "{metodo} {ruta}");
        assert!(r.cuerpo.is_empty());
    }
    // método que la ruta no tiene: 405 antes que el 401 (y que el 404 de un id que no es un número)
    for (metodo, ruta) in [
        ("GET", "/api/avatares/1/invertir"),
        ("GET", "/api/avatares/abc/invertir"),
        ("GET", "/api/avatares/desbloquear/invertir"),
        ("DELETE", "/api/avatares"),
        ("GET", "/api/avatares/desbloquear/1"),
    ] {
        let pedido = axum::http::Request::builder()
            .method(metodo)
            .uri(ruta)
            .body(axum::body::Body::empty())
            .unwrap();
        let r = pedir(&app, pedido).await;
        assert_eq!(r.estado, StatusCode::METHOD_NOT_ALLOWED, "{metodo} {ruta}");
    }
}

#[tokio::test]
async fn coleccion_banco_y_bloqueados() {
    let e = Escuela::crear(320).await;
    let app = e.app();
    let r = pedir(&app, get_con("/api/avatares", &e.auth())).await;
    assert_eq!(r.estado, StatusCode::OK);
    let j = r.json();
    assert_eq!(j["xpBanco"], 320);
    assert_eq!(ids(&j["coleccion"]), vec![i64::from(e.coleccion)]);
    let base = &j["coleccion"][0];
    assert_eq!(base["avatar"]["id"], e.base);
    assert_eq!(base["nivel"], 1);
    assert_eq!(base["etapa"], 1);
    assert_eq!(base["nombreEtapa"], "Semilla");
    assert_eq!(base["proximaEtapa"], "Brote");
    assert_eq!(base["xpParaSiguiente"], 100);
    assert_eq!(base["esBase"], true);
    assert_eq!(base["esActivo"], true);
    assert_eq!(base["completo"], false);

    // bloqueados: los activos que no tiene (el inactivo no aparece, el base tampoco)
    let bloqueados = ids(&j["bloqueados"]);
    assert!(bloqueados.contains(&i64::from(e.otro)));
    assert!(!bloqueados.contains(&i64::from(e.base)));
    assert!(!bloqueados.contains(&i64::from(e.inactivo)));
    let otro = j["bloqueados"]
        .as_array()
        .unwrap()
        .iter()
        .find(|a| a["id"] == e.otro)
        .unwrap();
    assert_eq!(otro["costoDesbloqueo"], 500);
    assert_eq!(otro["nombresEtapas"], json!(["Semilla", "Brote"]));
    e.limpiar().await;
}

#[tokio::test]
async fn invertir_sube_de_nivel_y_descuenta_del_banco() {
    let e = Escuela::crear(1000).await;
    let app = e.app();
    let ruta = format!("/api/avatares/{}/invertir", e.coleccion);

    // 100 (nivel 1 → 2) + 150 (nivel 2 → 3, cambia de etapa) + 20 de sobra en el nivel 3
    let r = pedir(&app, post(&ruta, json!({ "xp": 270 }), &e.auth())).await;
    assert_eq!(r.estado, StatusCode::OK, "{:?}", r.json());
    let j = r.json();
    assert_eq!(
        j["resultado"],
        json!({ "xpUsada": 270, "nivelAnterior": 1, "nivelNuevo": 3, "subioNivel": true, "cambioEtapa": true })
    );
    assert_eq!(j["avatar"]["nivel"], 3);
    assert_eq!(j["avatar"]["etapa"], 2);
    assert_eq!(j["avatar"]["xpEnNivel"], 20);
    assert_eq!(j["avatar"]["xpTotalInvertida"], 270);
    // al avatar le faltan nombres de etapa: "Etapa N"
    assert_eq!(j["avatar"]["nombreEtapa"], "Brote");
    assert_eq!(j["avatar"]["proximaEtapa"], "Etapa 3");
    assert_eq!(j["xpBanco"], 730);
    assert_eq!(e.xp_banco(e.alumno).await, 730);

    // la XP que sobra al completarlo no se usa
    let r = pedir(&app, post(&ruta, json!({ "xp": 730 }), &e.auth())).await;
    let j = r.json();
    // faltan 200-20 + 250 + 300 + 350 = 1080 > 730: queda en el nivel 6
    assert_eq!(j["resultado"]["xpUsada"], 730);
    assert_eq!(j["xpBanco"], 0);

    sqlx::query(r#"UPDATE "Estudiantes" SET "XpBanco" = 5000 WHERE "Id" = $1"#)
        .bind(e.alumno)
        .execute(&e.pool)
        .await
        .unwrap();
    let r = pedir(&app, post(&ruta, json!({ "xp": 5000 }), &e.auth())).await;
    let j = r.json();
    assert_eq!(j["avatar"]["nivel"], 8);
    assert_eq!(j["avatar"]["completo"], true);
    assert_eq!(j["avatar"]["proximaEtapa"], Value::Null);
    assert_eq!(j["avatar"]["xpParaSiguiente"], 0);
    let usada = j["resultado"]["xpUsada"].as_i64().unwrap();
    assert_eq!(usada, 350 + 400);
    assert_eq!(j["xpBanco"], 5000 - usada);

    // completo: 400
    let r = pedir(&app, post(&ruta, json!({ "xp": 1 }), &e.auth())).await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "Este avatar ya está completo" })
    );
    e.limpiar().await;
}

#[tokio::test]
async fn invertir_valida_la_xp_y_que_el_avatar_sea_del_alumno() {
    let e = Escuela::crear(50).await;
    let app = e.app();
    let ruta = format!("/api/avatares/{}/invertir", e.coleccion);

    for cuerpo in [json!({}), json!({ "xp": 0 }), json!({ "xp": 1_000_001 })] {
        let r = pedir(&app, post(&ruta, cuerpo.clone(), &e.auth())).await;
        assert_eq!(r.estado, StatusCode::BAD_REQUEST, "{cuerpo}");
        assert_eq!(
            r.json()["errors"]["Xp"],
            json!(["The field Xp must be between 1 and 1000000."])
        );
    }

    // propiedades sin distinguir mayúsculas y números como texto, como System.Text.Json en ASP.NET
    let r = pedir(&app, post(&ruta, json!({ "XP": "60" }), &e.auth())).await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "No tenés suficiente XP en el banco" })
    );
    let r = pedir(&app, post(&ruta, json!({ "Xp": "10" }), &e.auth())).await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(r.json()["xpBanco"], 40);

    // un avatar de la colección de otro alumno: 404
    let (_, ajeno, _) = e.otro_alumno(0).await;
    let r = pedir(
        &app,
        post(
            &format!("/api/avatares/{ajeno}/invertir"),
            json!({ "xp": 1 }),
            &e.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
    assert_eq!(r.json()["status"], 404);
    assert_eq!(e.xp_banco(e.alumno).await, 40);
    e.limpiar().await;
}

#[tokio::test]
async fn activar_otro_avatar_de_la_coleccion() {
    let e = Escuela::crear(0).await;
    let app = e.app();
    let segundo = e.dar_avatar(e.alumno, e.otro, 1, 0).await;

    let r = pedir(
        &app,
        post(
            &format!("/api/avatares/{segundo}/activar"),
            json!(null),
            &e.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::NO_CONTENT);
    assert!(r.cuerpo.is_empty());
    let j = pedir(&app, get_con("/api/avatares", &e.auth()))
        .await
        .json();
    let activos: Vec<i64> = j["coleccion"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|a| a["esActivo"] == true)
        .map(|a| a["id"].as_i64().unwrap())
        .collect();
    assert_eq!(activos, vec![i64::from(segundo)]);

    // de otro alumno o inexistente: 404
    let (_, ajeno, _) = e.otro_alumno(0).await;
    for id in [ajeno, 0] {
        let r = pedir(
            &app,
            post(
                &format!("/api/avatares/{id}/activar"),
                json!(null),
                &e.auth(),
            ),
        )
        .await;
        assert_eq!(r.estado, StatusCode::NOT_FOUND, "{id}");
    }
    e.limpiar().await;
}

#[tokio::test]
async fn desbloquear_cobra_el_costo_una_sola_vez() {
    let e = Escuela::crear(499).await;
    let app = e.app();
    let ruta = format!("/api/avatares/desbloquear/{}", e.otro);

    let r = pedir(&app, post(&ruta, json!(null), &e.auth())).await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json(),
        json!({ "mensaje": "Necesitás 500 XP para desbloquearlo" })
    );

    sqlx::query(r#"UPDATE "Estudiantes" SET "XpBanco" = 650 WHERE "Id" = $1"#)
        .bind(e.alumno)
        .execute(&e.pool)
        .await
        .unwrap();
    let r = pedir(&app, post(&ruta, json!(null), &e.auth())).await;
    assert_eq!(r.estado, StatusCode::OK);
    assert_eq!(r.json(), json!({ "xpBanco": 150 }));

    let j = pedir(&app, get_con("/api/avatares", &e.auth()))
        .await
        .json();
    assert_eq!(j["coleccion"].as_array().unwrap().len(), 2);
    let nuevo = &j["coleccion"][1];
    assert_eq!(nuevo["avatar"]["id"], e.otro);
    assert_eq!(nuevo["nivel"], 1);
    assert_eq!(nuevo["esActivo"], false);
    assert!(!ids(&j["bloqueados"]).contains(&i64::from(e.otro)));

    // ya lo tiene: 409 (antes de mirar la XP)
    let r = pedir(&app, post(&ruta, json!(null), &e.auth())).await;
    assert_eq!(r.estado, StatusCode::CONFLICT);
    assert_eq!(r.json(), json!({ "mensaje": "Ya tenés este avatar" }));

    // inexistente o inactivo: 404
    for id in [e.inactivo, 0] {
        let r = pedir(
            &app,
            post(
                &format!("/api/avatares/desbloquear/{id}"),
                json!(null),
                &e.auth(),
            ),
        )
        .await;
        assert_eq!(r.estado, StatusCode::NOT_FOUND, "{id}");
    }
    assert_eq!(e.xp_banco(e.alumno).await, 150);
    e.limpiar().await;
}

#[tokio::test]
async fn pedidos_simultaneos_no_gastan_la_misma_xp() {
    let e = Escuela::crear(150).await;
    let app = e.app();
    let ruta = format!("/api/avatares/{}/invertir", e.coleccion);

    // dos inversiones de 100 con 150 en el banco: una sola pasa
    let (a, b) = tokio::join!(
        pedir(&app, post(&ruta, json!({ "xp": 100 }), &e.auth())),
        pedir(&app, post(&ruta, json!({ "xp": 100 }), &e.auth())),
    );
    let mut estados = [a.estado, b.estado];
    estados.sort();
    assert_eq!(estados, [StatusCode::OK, StatusCode::BAD_REQUEST]);
    assert_eq!(e.xp_banco(e.alumno).await, 50);

    // dos desbloqueos del mismo avatar: uno pasa, el otro ya lo tiene
    sqlx::query(r#"UPDATE "Estudiantes" SET "XpBanco" = 2000 WHERE "Id" = $1"#)
        .bind(e.alumno)
        .execute(&e.pool)
        .await
        .unwrap();
    let ruta = format!("/api/avatares/desbloquear/{}", e.otro);
    let (a, b) = tokio::join!(
        pedir(&app, post(&ruta, json!(null), &e.auth())),
        pedir(&app, post(&ruta, json!(null), &e.auth())),
    );
    let mut estados = [a.estado, b.estado];
    estados.sort();
    assert_eq!(estados, [StatusCode::OK, StatusCode::CONFLICT]);
    assert_eq!(e.xp_banco(e.alumno).await, 1500);
    e.limpiar().await;
}
