//! Pruebas de /api/admin (panel de administración): sesión y rol, ruteo, cookie del panel con su
//! control anti-CSRF, escuelas con cursos, recreos y tachos, alumnos, auditoría de entregas, avatares,
//! grupos, estadísticas y hora del servidor. Cada prueba crea su escuela y sus datos en la base local
//! y los borra al terminar. Las listas globales tienen datos de otras pruebas: se mira sólo lo propio.

mod comun;

use axum::Router;
use axum::body::Body;
use axum::http::{Request, StatusCode};
use comun::{Respuesta, get_con, pedir, post, put, unico};
use resi_api::models::Rol;
use resi_api::services::{contrasena, tokens};
use resi_api::{EstadoApp, crear_router};
use serde_json::{Value, json};
use sqlx::PgPool;

/// Las 26 rutas del panel (con id 0 donde va un número).
const RUTAS: [(&str, &str); 26] = [
    ("GET", "/api/admin/estadisticas"),
    ("GET", "/api/admin/escuelas"),
    ("POST", "/api/admin/escuelas"),
    ("GET", "/api/admin/escuelas/0"),
    ("PUT", "/api/admin/escuelas/0"),
    ("DELETE", "/api/admin/escuelas/0"),
    ("POST", "/api/admin/escuelas/0/cursos"),
    ("DELETE", "/api/admin/cursos/0"),
    ("POST", "/api/admin/escuelas/0/recreos"),
    ("PUT", "/api/admin/recreos/0"),
    ("DELETE", "/api/admin/recreos/0"),
    ("GET", "/api/admin/tachos"),
    ("POST", "/api/admin/tachos"),
    ("PUT", "/api/admin/tachos/0"),
    ("POST", "/api/admin/tachos/0/regenerar"),
    ("DELETE", "/api/admin/tachos/0"),
    ("GET", "/api/admin/estudiantes"),
    ("PUT", "/api/admin/estudiantes/0/activo"),
    ("PUT", "/api/admin/estudiantes/0/password"),
    ("GET", "/api/admin/entregas"),
    ("GET", "/api/admin/avatares"),
    ("POST", "/api/admin/avatares"),
    ("PUT", "/api/admin/avatares/0"),
    ("GET", "/api/admin/grupos"),
    ("DELETE", "/api/admin/grupos/0"),
    ("GET", "/api/admin/hora-servidor"),
];

/// Un pedido con cualquier método, cuerpo JSON opcional y cabeceras.
fn pedido(
    metodo: &str,
    ruta: &str,
    cuerpo: Option<Value>,
    cabeceras: &[(&str, &str)],
) -> Request<Body> {
    let mut p = Request::builder().method(metodo).uri(ruta);
    if cuerpo.is_some() {
        p = p.header("content-type", "application/json");
    }
    for (n, v) in cabeceras {
        p = p.header(*n, *v);
    }
    let cuerpo = cuerpo.map_or_else(Body::empty, |c| Body::from(c.to_string()));
    p.body(cuerpo).unwrap()
}

/// Una escuela propia de la prueba, con un curso, un avatar y la sesión de un administrador.
struct Panel {
    pool: PgPool,
    estado: EstadoApp,
    escuela: i32,
    curso: i32,
    avatar: i32,
    admin: String,
    /// Escuelas y avatares creados por la API durante la prueba (para borrarlos al final).
    escuelas: Vec<i32>,
    avatares: Vec<i32>,
}

impl Panel {
    async fn crear() -> Self {
        let estado = comun::estado().await;
        let pool = estado.pool.clone();
        let escuela = Self::nueva_escuela(&pool, &unico("escuela")).await;
        let curso: i32 = sqlx::query_scalar(
            r#"INSERT INTO "Cursos" ("EscuelaId", "Nombre") VALUES ($1, '4° 2°') RETURNING "Id""#,
        )
        .bind(escuela)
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
        let admin = tokens::crear(&estado.config, 1, "admin", Rol::Admin, None).unwrap();
        Self {
            pool,
            estado,
            escuela,
            curso,
            avatar,
            admin: format!("Bearer {admin}"),
            escuelas: vec![],
            avatares: vec![],
        }
    }

    async fn nueva_escuela(pool: &PgPool, nombre: &str) -> i32 {
        sqlx::query_scalar(
            r#"INSERT INTO "Escuelas" ("Nombre", "Direccion", "Activa", "CreadaEn")
               VALUES ($1, 'Calle de prueba 123', TRUE, now()) RETURNING "Id""#,
        )
        .bind(nombre)
        .fetch_one(pool)
        .await
        .unwrap()
    }

    fn app(&self) -> Router {
        crear_router(self.estado.clone())
    }

    fn auth(&self) -> [(&str, &str); 1] {
        [("authorization", self.admin.as_str())]
    }

    async fn get(&self, ruta: &str) -> Respuesta {
        pedir(&self.app(), get_con(ruta, &self.auth())).await
    }

    async fn post(&self, ruta: &str, cuerpo: Value) -> Respuesta {
        pedir(&self.app(), post(ruta, cuerpo, &self.auth())).await
    }

    async fn put(&self, ruta: &str, cuerpo: Value) -> Respuesta {
        pedir(&self.app(), put(ruta, cuerpo, &self.auth())).await
    }

    async fn delete(&self, ruta: &str) -> Respuesta {
        pedir(&self.app(), pedido("DELETE", ruta, None, &self.auth())).await
    }

    /// Un alumno de la escuela de la prueba; devuelve su id y su usuario.
    async fn alumno(&self, nombre: &str) -> (i32, String) {
        let username = unico("alumno");
        let id = sqlx::query_scalar(
            r#"INSERT INTO "Estudiantes"
                 ("NombreCompleto", "Username", "PasswordHash", "EscuelaId", "CursoId", "Turno",
                  "XpBanco", "TotalReciclajes", "RachaActual", "RachaMaxima", "VidasRacha",
                  "AvatarBaseId", "Activo", "CreadoEn")
               VALUES ($1, $2, 'sin-clave', $3, $4, 'Manana', 0, 0, 0, 0, 0, $5, TRUE, now())
               RETURNING "Id""#,
        )
        .bind(nombre)
        .bind(&username)
        .bind(self.escuela)
        .bind(self.curso)
        .bind(self.avatar)
        .fetch_one(&self.pool)
        .await
        .unwrap();
        (id, username)
    }

    /// Crea una escuela por la API y la anota para borrarla al final.
    async fn escuela_por_api(&mut self, cuerpo: Value) -> i32 {
        let r = self.post("/api/admin/escuelas", cuerpo).await;
        assert_eq!(r.estado, StatusCode::OK, "{:?}", r.json());
        let id = r.json()["id"].as_i64().unwrap() as i32;
        self.escuelas.push(id);
        id
    }

    async fn limpiar(self) {
        let p = &self.pool;
        let mut escuelas = self.escuelas.clone();
        escuelas.push(self.escuela);
        for consulta in [
            r#"DELETE FROM "Mensajes" WHERE "GrupoId" IN (SELECT "Id" FROM "Grupos" WHERE "EscuelaId" = ANY($1))"#,
            r#"DELETE FROM "Grupos" WHERE "EscuelaId" = ANY($1)"#,
            r#"DELETE FROM "Entregas" WHERE "EscuelaId" = ANY($1)"#,
            r#"DELETE FROM "Estudiantes" WHERE "EscuelaId" = ANY($1)"#,
            r#"DELETE FROM "Escuelas" WHERE "Id" = ANY($1)"#,
        ] {
            sqlx::query(consulta)
                .bind(&escuelas)
                .execute(p)
                .await
                .unwrap();
        }
        let mut avatares = self.avatares.clone();
        avatares.push(self.avatar);
        sqlx::query(r#"DELETE FROM "Avatares" WHERE "Id" = ANY($1)"#)
            .bind(&avatares)
            .execute(p)
            .await
            .unwrap();
    }
}

fn claves(errores: &Value) -> Vec<String> {
    errores["errors"]
        .as_object()
        .unwrap()
        .keys()
        .cloned()
        .collect()
}

#[tokio::test]
async fn sin_sesion_401_y_con_sesion_de_alumno_403_sin_cuerpo() {
    let estado = comun::estado().await;
    let app = crear_router(estado.clone());
    let alumno = tokens::crear(&estado.config, 1, "alumno", Rol::Estudiante, None).unwrap();
    let alumno = format!("Bearer {alumno}");
    for (metodo, ruta) in RUTAS {
        // cuerpo inválido a propósito: sin sesión no se llega a leerlo
        let cuerpo = matches!(metodo, "POST" | "PUT").then(|| json!({}));
        let r = pedir(&app, pedido(metodo, ruta, cuerpo.clone(), &[])).await;
        assert_eq!(r.estado, StatusCode::UNAUTHORIZED, "{metodo} {ruta}");
        assert!(r.cuerpo.is_empty());
        let r = pedir(
            &app,
            pedido(metodo, ruta, cuerpo, &[("authorization", &alumno)]),
        )
        .await;
        assert_eq!(r.estado, StatusCode::FORBIDDEN, "{metodo} {ruta}");
        assert!(r.cuerpo.is_empty());
    }
}

#[tokio::test]
async fn el_ruteo_responde_antes_de_pedir_la_sesion() {
    let app = crear_router(comun::estado().await);
    for (metodo, ruta, esperado) in [
        ("GET", "/api/admin/escuelas/abc", StatusCode::NOT_FOUND),
        (
            "GET",
            "/api/admin/escuelas/99999999999",
            StatusCode::NOT_FOUND,
        ),
        ("DELETE", "/api/admin/cursos/1.5", StatusCode::NOT_FOUND),
        (
            "POST",
            "/api/admin/tachos/x/regenerar",
            StatusCode::NOT_FOUND,
        ),
        ("GET", "/api/admin/escuelas/-1", StatusCode::UNAUTHORIZED),
        (
            "POST",
            "/api/admin/escuelas/1",
            StatusCode::METHOD_NOT_ALLOWED,
        ),
        (
            "GET",
            "/api/admin/escuelas/abc/cursos",
            StatusCode::METHOD_NOT_ALLOWED,
        ),
        ("GET", "/api/admin/cursos/1", StatusCode::METHOD_NOT_ALLOWED),
        (
            "POST",
            "/api/admin/hora-servidor",
            StatusCode::METHOD_NOT_ALLOWED,
        ),
        ("GET", "/api/admin/no-existe", StatusCode::NOT_FOUND),
    ] {
        let r = pedir(&app, pedido(metodo, ruta, None, &[])).await;
        assert_eq!(r.estado, esperado, "{metodo} {ruta}");
    }
}

#[tokio::test]
async fn la_cookie_del_panel_pide_la_cabecera_anti_csrf_para_cambiar_datos() {
    let p = Panel::crear().await;
    let cookie = format!("resi_admin={}", p.admin.trim_start_matches("Bearer "));
    let r = pedir(
        &p.app(),
        get_con("/api/admin/avatares", &[("cookie", &cookie)]),
    )
    .await;
    assert_eq!(r.estado, StatusCode::OK);

    let borrar = "/api/admin/recreos/0";
    let r = pedir(
        &p.app(),
        pedido("DELETE", borrar, None, &[("cookie", &cookie)]),
    )
    .await;
    assert_eq!(r.estado, StatusCode::FORBIDDEN);
    // ASP.NET lo escribe a mano: sin charset
    assert_eq!(r.cabeceras["content-type"], "application/json");
    assert_eq!(
        r.json()["mensaje"],
        "Pedido bloqueado por seguridad (falta la cabecera anti-CSRF)."
    );
    let con_cabecera = [("cookie", cookie.as_str()), ("x-resi-csrf", "1")];
    let r = pedir(&p.app(), pedido("DELETE", borrar, None, &con_cabecera)).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
    // con su propio Bearer, la cookie no cuenta (ni para la sesión ni para el control)
    let bearer_y_cookie = [
        ("cookie", cookie.as_str()),
        ("authorization", p.admin.as_str()),
    ];
    let r = pedir(&p.app(), pedido("DELETE", borrar, None, &bearer_y_cookie)).await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);
    p.limpiar().await;
}

#[tokio::test]
async fn escuelas_alta_detalle_edicion_y_baja() {
    let mut p = Panel::crear().await;
    let nombre = unico("escuela");
    let id = p
        .escuela_por_api(json!({ "nombre": format!("  {nombre}  "), "direccion": "  Calle 1  " }))
        .await;
    let (direccion, activa): (String, bool) =
        sqlx::query_as(r#"SELECT "Direccion", "Activa" FROM "Escuelas" WHERE "Id" = $1"#)
            .bind(id)
            .fetch_one(&p.pool)
            .await
            .unwrap();
    assert_eq!((direccion.as_str(), activa), ("Calle 1", true));

    // Cursos en el orden de .NET (ICU), recreos por turno y hora, tachos por ubicación.
    for consulta in [
        r#"INSERT INTO "Cursos" ("EscuelaId", "Nombre")
           SELECT $1, c FROM unnest(ARRAY['b', 'B', 'á', 'a', '10°', '2°']) c WHERE $2 <> ''"#,
        r#"INSERT INTO "Recreos" ("EscuelaId", "Nombre", "Turno", "Modalidad", "HoraInicio", "HoraFin", "DiasSemana", "Activo")
           SELECT $1, n, t, m, i::time, f::time, d::integer[], a FROM (VALUES
             ('Tarde', 'Tarde', 'Normal', '13:00', '13:10', '{1}', TRUE),
             ('Segundo', 'Manana', 'Taller', '10:00', '10:10', '{}', FALSE),
             ('Primero', 'Manana', 'Normal', '08:00:30.25', '08:10', '{0,6}', TRUE)) v(n, t, m, i, f, d, a)
           WHERE $2 <> ''"#,
        r#"INSERT INTO "Tachos" ("EscuelaId", "Ubicacion", "NfcToken", "QrCodigo", "Activo")
           SELECT $1, u, 'nfc-' || $2 || u, 'qr-' || $2 || u, TRUE FROM unnest(ARRAY['patio', 'Árbol', 'aula']) u"#,
    ] {
        sqlx::query(consulta)
            .bind(id)
            .bind(&nombre)
            .execute(&p.pool)
            .await
            .unwrap();
    }
    let r = p.get(&format!("/api/admin/escuelas/{id}")).await;
    assert_eq!(r.estado, StatusCode::OK);
    let e = r.json();
    assert_eq!(
        (e["nombre"].as_str(), e["activa"].as_bool()),
        (Some(nombre.as_str()), Some(true))
    );
    let nombres = |lista: &Value, campo: &str| -> Vec<String> {
        lista
            .as_array()
            .unwrap()
            .iter()
            .map(|x| x[campo].as_str().unwrap().to_string())
            .collect()
    };
    assert_eq!(
        nombres(&e["cursos"], "nombre"),
        ["10°", "2°", "a", "á", "b", "B"]
    );
    assert_eq!(
        nombres(&e["recreos"], "nombre"),
        ["Primero", "Segundo", "Tarde"]
    );
    assert_eq!(e["recreos"][0]["horaInicio"], "08:00:30.2500000");
    assert_eq!(e["recreos"][0]["diasSemana"], json!([0, 6]));
    assert_eq!(e["recreos"][1]["modalidad"], "Taller");
    assert_eq!(
        nombres(&e["tachos"], "ubicacion"),
        ["Árbol", "aula", "patio"]
    );

    let r = p.get("/api/admin/escuelas").await;
    let fila = r
        .json()
        .as_array()
        .unwrap()
        .iter()
        .find(|x| x["id"] == id)
        .cloned()
        .unwrap();
    assert_eq!(
        (
            fila["cursos"].as_i64(),
            fila["recreos"].as_i64(),
            fila["tachos"].as_i64()
        ),
        (Some(6), Some(3), Some(3))
    );

    let r = p
        .put(
            &format!("/api/admin/escuelas/{id}"),
            json!({ "nombre": nombre, "direccion": " ", "activa": false }),
        )
        .await;
    assert_eq!(r.estado, StatusCode::NO_CONTENT);
    assert_eq!(
        p.get(&format!("/api/admin/escuelas/{id}")).await.json()["direccion"],
        ""
    );
    let r = p
        .put(
            "/api/admin/escuelas/0",
            json!({ "nombre": "x", "direccion": "" }),
        )
        .await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);

    // Con alumnos no se borra; sin alumnos se borra con sus cursos, recreos y tachos.
    p.alumno("Alguien").await;
    let r = p
        .delete(&format!("/api/admin/escuelas/{}", p.escuela))
        .await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.json()["mensaje"],
        "La escuela tiene estudiantes; desactivala en lugar de borrarla"
    );
    assert_eq!(
        p.delete(&format!("/api/admin/escuelas/{id}")).await.estado,
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        p.delete(&format!("/api/admin/escuelas/{id}")).await.estado,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        p.get(&format!("/api/admin/escuelas/{id}")).await.estado,
        StatusCode::NOT_FOUND
    );
    p.limpiar().await;
}

#[tokio::test]
async fn errores_de_validacion_en_el_orden_de_aspnet() {
    let p = Panel::crear().await;
    let r = p.post("/api/admin/escuelas", json!({})).await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        r.cabeceras["content-type"],
        "application/problem+json; charset=utf-8"
    );
    assert_eq!(claves(&r.json()), ["Nombre", "Direccion"]);
    assert_eq!(
        r.json()["errors"]["Direccion"],
        json!(["The Direccion field is required."])
    );

    let r = p
        .post(
            "/api/admin/escuelas",
            json!({ "nombre": "x".repeat(201), "direccion": "y".repeat(301) }),
        )
        .await;
    assert_eq!(
        r.json()["errors"],
        json!({
            "Nombre": ["The field Nombre must be a string with a maximum length of 200."],
            "Direccion": ["The field Direccion must be a string with a maximum length of 300."],
        })
    );

    let r = p.post("/api/admin/avatares", json!({})).await;
    assert_eq!(
        claves(&r.json()),
        ["Clase", "Clave", "Nombre", "Descripcion", "NombresEtapas"]
    );

    let r = p
        .get("/api/admin/entregas?escuelaId=a&estado=x&pagina=b")
        .await;
    assert_eq!(claves(&r.json()), ["estado", "pagina", "escuelaId"]);
    p.limpiar().await;
}

#[tokio::test]
async fn cursos_repetidos_y_con_alumnos() {
    let p = Panel::crear().await;
    let ruta = format!("/api/admin/escuelas/{}/cursos", p.escuela);
    let r = p.post(&ruta, json!({ "nombre": " 3° 1° " })).await;
    assert_eq!(r.estado, StatusCode::OK);
    let curso = r.json()["id"].as_i64().unwrap();
    let r = p.post(&ruta, json!({ "nombre": "3° 1°" })).await;
    assert_eq!(
        (r.estado, r.json()["mensaje"].as_str()),
        (StatusCode::CONFLICT, Some("El curso ya existe"))
    );
    assert_eq!(
        p.post(&ruta, json!({ "nombre": "3° 1° B" })).await.estado,
        StatusCode::OK
    );
    // `[StringLength(20)]` cuenta los espacios de antes de recortar
    let r = p
        .post(&ruta, json!({ "nombre": format!(" {} ", "x".repeat(20)) }))
        .await;
    assert_eq!(r.estado, StatusCode::BAD_REQUEST);
    assert_eq!(
        p.post("/api/admin/escuelas/0/cursos", json!({ "nombre": "a" }))
            .await
            .estado,
        StatusCode::NOT_FOUND
    );

    p.alumno("Con curso").await;
    let r = p.delete(&format!("/api/admin/cursos/{}", p.curso)).await;
    assert_eq!(
        r.json()["mensaje"],
        "Hay estudiantes asignados a este curso"
    );
    assert_eq!(
        p.delete(&format!("/api/admin/cursos/{curso}")).await.estado,
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        p.delete(&format!("/api/admin/cursos/{curso}")).await.estado,
        StatusCode::NOT_FOUND
    );
    p.limpiar().await;
}

#[tokio::test]
async fn recreos_con_horas_dias_y_valores_por_defecto() {
    let p = Panel::crear().await;
    let ruta = format!("/api/admin/escuelas/{}/recreos", p.escuela);
    let r = p
        .post(&ruta, json!({ "nombre": " Largo ", "turno": "Tarde", "modalidad": "taller", "horaInicio": "9:5",
                             "horaFin": "10:20:30.5", "diasSemana": [5, 5, 1, 7, -1, 3], "activo": false }))
        .await;
    assert_eq!(r.estado, StatusCode::OK, "{:?}", r.json());
    let largo = r.json()["id"].as_i64().unwrap() as i32;
    let r = p
        .post(&ruta, json!({ "nombre": "Por defecto", "horaFin": "0:01" }))
        .await;
    let defecto = r.json()["id"].as_i64().unwrap() as i32;
    let fila = |id: i32| {
        sqlx::query_as::<_, (String, String, String, String, String, Vec<i32>, bool)>(
            r#"SELECT "Nombre", "Turno", "Modalidad", "HoraInicio"::text, "HoraFin"::text, "DiasSemana", "Activo"
               FROM "Recreos" WHERE "Id" = $1"#,
        )
        .bind(id)
        .fetch_one(&p.pool)
    };
    assert_eq!(
        fila(largo).await.unwrap(),
        (
            "Largo".into(),
            "Tarde".into(),
            "Taller".into(),
            "09:05:00".into(),
            "10:20:30.5".into(),
            vec![5, 1, 3],
            false
        )
    );
    assert_eq!(
        fila(defecto).await.unwrap(),
        (
            "Por defecto".into(),
            "Manana".into(),
            "Normal".into(),
            "00:00:00".into(),
            "00:01:00".into(),
            vec![1, 2, 3, 4, 5],
            true
        )
    );

    for cuerpo in [
        json!({ "nombre": "Igual", "horaInicio": "10:00", "horaFin": "10:00" }),
        json!({ "nombre": "Nada" }),
    ] {
        let r = p.post(&ruta, cuerpo).await;
        assert_eq!(
            r.json()["mensaje"],
            "La hora de fin debe ser posterior al inicio"
        );
    }
    for hora in ["24:00", "10:00 ", "1.10:00", "10:00:00.12345678"] {
        let r = p
            .post(
                &ruta,
                json!({ "nombre": "x", "horaInicio": "09:00", "horaFin": hora }),
            )
            .await;
        assert_eq!(r.estado, StatusCode::BAD_REQUEST, "{hora}");
    }
    // la escuela (o el recreo) que no existe antes que las horas
    let al_reves = json!({ "nombre": "x", "horaInicio": "11:00", "horaFin": "10:00" });
    assert_eq!(
        p.post("/api/admin/escuelas/0/recreos", al_reves.clone())
            .await
            .estado,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        p.put("/api/admin/recreos/0", al_reves.clone()).await.estado,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        p.put(&format!("/api/admin/recreos/{largo}"), al_reves)
            .await
            .estado,
        StatusCode::BAD_REQUEST
    );

    let r = p
        .put(&format!("/api/admin/recreos/{largo}"), json!({ "nombre": "Editado", "horaInicio": "12:00", "horaFin": "12:30", "diasSemana": [9] }))
        .await;
    assert_eq!(r.estado, StatusCode::NO_CONTENT);
    let editado = fila(largo).await.unwrap();
    assert_eq!(
        (editado.1.as_str(), editado.5.len(), editado.6),
        ("Manana", 0, true)
    );
    assert_eq!(
        p.delete(&format!("/api/admin/recreos/{defecto}"))
            .await
            .estado,
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        p.delete(&format!("/api/admin/recreos/{defecto}"))
            .await
            .estado,
        StatusCode::NOT_FOUND
    );
    p.limpiar().await;
}

#[tokio::test]
async fn tachos_con_codigos_conflictos_y_baja() {
    let p = Panel::crear().await;
    let azar = |codigo: &str, prefijo: &str| {
        codigo.len() == prefijo.len() + 25
            && codigo.starts_with(&format!("{prefijo}-"))
            && codigo[prefijo.len() + 1..]
                .chars()
                .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_lowercase())
    };
    let r = p
        .post(
            "/api/admin/tachos",
            json!({ "escuelaId": p.escuela, "ubicacion": " Patio ", "nfcToken": "  " }),
        )
        .await;
    assert_eq!(r.estado, StatusCode::OK, "{:?}", r.json());
    let t = r.json();
    assert!(
        azar(t["nfcToken"].as_str().unwrap(), "NFC")
            && azar(t["qrCodigo"].as_str().unwrap(), "RESI-TACHO"),
        "{t}"
    );
    let tacho = t["id"].as_i64().unwrap();

    let propio = unico("NFC");
    let r = p
        .post("/api/admin/tachos", json!({ "escuelaId": p.escuela.to_string(), "ubicacion": "Buffet", "nfcToken": format!(" {propio} ") }))
        .await;
    assert_eq!(r.json()["nfcToken"], propio.as_str());
    let otro = r.json()["id"].as_i64().unwrap();
    let r = p
        .post(
            "/api/admin/tachos",
            json!({ "escuelaId": p.escuela, "ubicacion": "x", "nfcToken": propio }),
        )
        .await;
    assert_eq!(
        (r.estado, r.json()["mensaje"].as_str()),
        (
            StatusCode::CONFLICT,
            Some("El token NFC o el código QR ya existen")
        )
    );
    let r = p
        .post(
            "/api/admin/tachos",
            json!({ "escuelaId": 0, "ubicacion": "x" }),
        )
        .await;
    assert_eq!(r.json()["mensaje"], "Escuela inválida");

    // Al editar: sin códigos quedan los de antes; uno repetido o una escuela que no existe dan 409.
    let ruta = format!("/api/admin/tachos/{tacho}");
    assert_eq!(
        p.put(
            &ruta,
            json!({ "escuelaId": p.escuela, "ubicacion": "Pasillo", "activo": false })
        )
        .await
        .estado,
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        p.put(
            &ruta,
            json!({ "escuelaId": p.escuela, "ubicacion": "x", "nfcToken": propio })
        )
        .await
        .estado,
        StatusCode::CONFLICT
    );
    assert_eq!(
        p.put(&ruta, json!({ "escuelaId": 0, "ubicacion": "x" }))
            .await
            .estado,
        StatusCode::CONFLICT
    );
    assert_eq!(
        p.put(
            "/api/admin/tachos/0",
            json!({ "escuelaId": p.escuela, "ubicacion": "x" })
        )
        .await
        .estado,
        StatusCode::NOT_FOUND
    );
    let lista = p
        .get(&format!("/api/admin/tachos?escuelaId={}", p.escuela))
        .await
        .json();
    assert_eq!(lista.as_array().unwrap().len(), 2);
    assert_eq!(
        (lista[1]["ubicacion"].as_str(), lista[1]["activo"].as_bool()),
        (Some("Pasillo"), Some(false))
    );
    assert_eq!(lista[1]["nfcToken"], t["nfcToken"]);

    let r = p
        .post(&format!("/api/admin/tachos/{tacho}/regenerar"), json!({}))
        .await;
    assert!(azar(r.json()["nfcToken"].as_str().unwrap(), "NFC"));
    assert_ne!(r.json()["nfcToken"], t["nfcToken"]);

    // Con entregas queda inactivo; sin entregas se borra.
    let (alumno, _) = p.alumno("Con canje").await;
    sqlx::query(r#"INSERT INTO "Entregas" ("EstudianteId", "EscuelaId", "TachoId", "FechaHora", "Estado", "XpOtorgada") VALUES ($1, $2, $3, now(), 'Canjeado', 50)"#)
        .bind(alumno)
        .bind(p.escuela)
        .bind(otro as i32)
        .execute(&p.pool)
        .await
        .unwrap();
    assert_eq!(
        p.delete(&format!("/api/admin/tachos/{otro}")).await.estado,
        StatusCode::NO_CONTENT
    );
    assert_eq!(p.delete(&ruta).await.estado, StatusCode::NO_CONTENT);
    let lista = p
        .get(&format!("/api/admin/tachos?escuelaId={}", p.escuela))
        .await
        .json();
    assert_eq!(
        lista,
        json!([{ "id": otro, "escuelaId": p.escuela, "escuela": lista[0]["escuela"], "ubicacion": "Buffet",
                               "nfcToken": propio, "qrCodigo": lista[0]["qrCodigo"], "activo": false, "canjes": 1 }])
    );
    assert_eq!(p.delete(&ruta).await.estado, StatusCode::NOT_FOUND);
    p.limpiar().await;
}

#[tokio::test]
async fn alumnos_busqueda_activo_y_clave() {
    let p = Panel::crear().await;
    let marca = unico("busca");
    let (barra, _) = p.alumno(&format!("Con\\Barra {marca}")).await;
    let (cien, usuario_cien) = p.alumno(&format!("Cien% {marca}")).await;
    let panel = &p;
    let buscar = |texto: &str| {
        let ruta = format!(
            "/api/admin/estudiantes?escuelaId={}&buscar={}",
            panel.escuela,
            urlencoding(texto)
        );
        async move {
            let r = panel.get(&ruta).await;
            assert_eq!(r.estado, StatusCode::OK);
            r.json()
                .as_array()
                .unwrap()
                .iter()
                .map(|x| x["id"].as_i64().unwrap() as i32)
                .collect::<Vec<_>>()
        }
    };
    // ESCAPE '': la barra invertida es una letra; `%` sigue siendo comodín
    assert_eq!(buscar("\\").await, [barra]);
    assert_eq!(buscar("%").await.len(), 2);
    assert_eq!(
        buscar(&format!("  {}  ", marca.to_uppercase())).await.len(),
        2
    );
    assert_eq!(buscar(&usuario_cien).await, [cien]);
    let r = p.get("/api/admin/estudiantes?escuelaId=x").await;
    assert_eq!(
        r.json()["errors"]["escuelaId"],
        json!(["The value 'x' is not valid."])
    );

    let activo = |id: i32| {
        sqlx::query_scalar::<_, bool>(r#"SELECT "Activo" FROM "Estudiantes" WHERE "Id" = $1"#)
            .bind(id)
            .fetch_one(&p.pool)
    };
    let ruta = format!("/api/admin/estudiantes/{cien}/activo");
    for (query, esperado) in [
        ("?valor=false", false),
        ("?Valor=%20TRUE%20", true),
        ("", false),
        ("?valor=true&valor=abc", true),
    ] {
        let r = pedir(
            &p.app(),
            pedido("PUT", &format!("{ruta}{query}"), None, &p.auth()),
        )
        .await;
        assert_eq!(r.estado, StatusCode::NO_CONTENT, "{query}");
        assert_eq!(activo(cien).await.unwrap(), esperado, "{query}");
    }
    for (query, mensaje) in [
        ("?valor=", "The value '' is invalid."),
        ("?valor=1", "The value '1' is not valid."),
    ] {
        let r = pedir(
            &p.app(),
            pedido("PUT", &format!("{ruta}{query}"), None, &p.auth()),
        )
        .await;
        assert_eq!(r.json()["errors"]["valor"], json!([mensaje]), "{query}");
    }
    let r = pedir(
        &p.app(),
        pedido(
            "PUT",
            "/api/admin/estudiantes/0/activo?valor=true",
            None,
            &p.auth(),
        ),
    )
    .await;
    assert_eq!(r.estado, StatusCode::NOT_FOUND);

    let ruta = format!("/api/admin/estudiantes/{barra}/password");
    let r = p.put(&ruta, json!({ "nuevaPassword": "corta" })).await;
    assert_eq!(
        r.json()["errors"]["NuevaPassword"],
        json!([
            "The field NuevaPassword must be a string with a minimum length of 6 and a maximum length of 100."
        ])
    );
    assert_eq!(
        p.put(&ruta, json!({ "NuevaPassword": "nueva clave segura" }))
            .await
            .estado,
        StatusCode::NO_CONTENT
    );
    let hash: String =
        sqlx::query_scalar(r#"SELECT "PasswordHash" FROM "Estudiantes" WHERE "Id" = $1"#)
            .bind(barra)
            .fetch_one(&p.pool)
            .await
            .unwrap();
    assert!(hash.starts_with("$2a$11$"), "{hash}");
    assert!(
        contrasena::verificar("nueva clave segura".into(), Some(hash))
            .await
            .unwrap()
    );
    p.limpiar().await;
}

/// Lo justo para armar un query string en las pruebas.
fn urlencoding(texto: &str) -> String {
    texto
        .bytes()
        .map(|b| match b {
            b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'_' | b'-' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

#[tokio::test]
async fn auditoria_paginada_y_filtrada() {
    let p = Panel::crear().await;
    let (alumno, usuario) = p.alumno("Auditado").await;
    sqlx::query(
        r#"INSERT INTO "Entregas" ("EstudianteId", "EscuelaId", "FechaHora", "Estado", "MaterialDetectado", "ConfianzaIA", "XpOtorgada")
           SELECT $1, $2, now() - g * interval '1 minute', CASE WHEN g % 3 = 0 THEN 'Canjeado' ELSE 'Rechazado' END, 'Papel', 0.1, 0
           FROM generate_series(1, 55) g"#,
    )
    .bind(alumno)
    .bind(p.escuela)
    .execute(&p.pool)
    .await
    .unwrap();
    let panel = &p;
    let pagina = |query: &str| {
        let ruta = format!("/api/admin/entregas?escuelaId={}{query}", panel.escuela);
        async move { panel.get(&ruta).await }
    };
    let r = pagina("").await.json();
    assert_eq!(
        (
            r["total"].as_i64(),
            r["pagina"].as_i64(),
            r["items"].as_array().unwrap().len()
        ),
        (Some(55), Some(1), 50)
    );
    let primera = &r["items"][0];
    assert_eq!(
        (
            primera["usuario"].as_str(),
            primera["tacho"].clone(),
            primera["confianzaIA"].as_f64()
        ),
        (Some(usuario.as_str()), Value::Null, Some(0.1))
    );
    let r = pagina("&pagina=2").await.json();
    assert_eq!(r["items"].as_array().unwrap().len(), 5);
    // la página se devuelve como vino; menos de 1 es la primera
    let r = pagina("&pagina=-3").await.json();
    assert_eq!(
        (r["pagina"].as_i64(), r["items"].as_array().unwrap().len()),
        (Some(-3), 50)
    );
    let r = pagina("&estado=canjeado").await.json();
    assert_eq!(r["total"].as_i64(), Some(18));
    let r = pagina("&estado=7").await.json();
    assert_eq!(r["errors"]["estado"], json!(["The value '7' is invalid."]));
    p.limpiar().await;
}

#[tokio::test]
async fn avatares_alta_y_edicion() {
    let mut p = Panel::crear().await;
    let nombre = unico("avatar");
    let base = json!({ "nombre": nombre, "clase": "Fruta", "clave": "base", "descripcion": "", "nombresEtapas": ["a", "b", "c", "d"] });
    let r = p
        .post("/api/admin/avatares", json!({ "nombre": format!("  {nombre}  "), "clase": " Fruta ", "clave": " İSTANBUL Kiwi ",
                                             "descripcion": "  Verde  ", "nombresEtapas": ["Semilla", null, " Flor ", ""],
                                             "costoDesbloqueo": -5, "activo": false }))
        .await;
    assert_eq!(r.estado, StatusCode::OK, "{:?}", r.json());
    let id = r.json()["id"].as_i64().unwrap();
    p.avatares.push(id as i32);
    let lista = p.get("/api/admin/avatares").await.json();
    let avatar = lista
        .as_array()
        .unwrap()
        .iter()
        .find(|a| a["id"] == id)
        .cloned()
        .unwrap();
    assert_eq!(
        avatar,
        json!({ "id": id, "nombre": nombre, "clase": "Fruta", "descripcion": "Verde", "clave": "İstanbul kiwi",
                "nombresEtapas": ["Semilla", null, " Flor ", ""], "costoDesbloqueo": 0, "activo": false })
    );

    let mut tres = base.clone();
    tres["nombresEtapas"] = json!(["a", "b", "c"]);
    let r = p.post("/api/admin/avatares", tres.clone()).await;
    assert_eq!(
        r.json()["mensaje"],
        "Debe indicar el nombre de las 4 etapas"
    );
    let ruta = format!("/api/admin/avatares/{id}");
    assert_eq!(
        p.put("/api/admin/avatares/0", tres.clone()).await.estado,
        StatusCode::NOT_FOUND
    );
    assert_eq!(p.put(&ruta, tres).await.estado, StatusCode::BAD_REQUEST);
    let mut editado = base.clone();
    editado["costoDesbloqueo"] = json!("700");
    assert_eq!(p.put(&ruta, editado).await.estado, StatusCode::NO_CONTENT);
    let (clave, costo, activo): (String, i32, bool) = sqlx::query_as(
        r#"SELECT "Clave", "CostoDesbloqueo", "Activo" FROM "Avatares" WHERE "Id" = $1"#,
    )
    .bind(id as i32)
    .fetch_one(&p.pool)
    .await
    .unwrap();
    assert_eq!((clave.as_str(), costo, activo), ("base", 700, true));
    p.limpiar().await;
}

#[tokio::test]
async fn grupos_se_borran_con_sus_mensajes() {
    let p = Panel::crear().await;
    let (alumno, _) = p.alumno("Creador").await;
    let grupo: i32 = sqlx::query_scalar(
        r#"INSERT INTO "Grupos" ("EscuelaId", "Nombre", "Descripcion", "Imagen", "CreadorId", "MiembrosPuedenEditar", "CreadoEn")
           VALUES ($1, 'Club', '', NULL, $2, FALSE, now()) RETURNING "Id""#,
    )
    .bind(p.escuela)
    .bind(alumno)
    .fetch_one(&p.pool)
    .await
    .unwrap();
    for consulta in [
        r#"INSERT INTO "GrupoMiembros" ("GrupoId", "EstudianteId", "Rol", "UnidoEn") VALUES ($1, $2, 'Creador', now())"#,
        r#"INSERT INTO "Mensajes" ("GrupoId", "AutorId", "Texto", "EnviadoEn") SELECT $1, $2, 'hola', now() FROM generate_series(1, 3)"#,
    ] {
        sqlx::query(consulta)
            .bind(grupo)
            .bind(alumno)
            .execute(&p.pool)
            .await
            .unwrap();
    }
    let lista = p.get("/api/admin/grupos").await.json();
    let fila = lista
        .as_array()
        .unwrap()
        .iter()
        .find(|g| g["id"] == grupo)
        .cloned()
        .unwrap();
    assert_eq!(
        (fila["miembros"].as_i64(), fila["mensajes"].as_i64()),
        (Some(1), Some(3))
    );
    assert!(fila["escuela"].is_string());

    assert_eq!(
        p.delete(&format!("/api/admin/grupos/{grupo}")).await.estado,
        StatusCode::NO_CONTENT
    );
    let restos: i64 = sqlx::query_scalar(r#"SELECT count(*) FROM "Mensajes" WHERE "GrupoId" = $1"#)
        .bind(grupo)
        .fetch_one(&p.pool)
        .await
        .unwrap();
    assert_eq!(restos, 0);
    assert_eq!(
        p.delete(&format!("/api/admin/grupos/{grupo}")).await.estado,
        StatusCode::NOT_FOUND
    );
    p.limpiar().await;
}

#[tokio::test]
async fn estadisticas_y_hora_del_servidor() {
    let p = Panel::crear().await;
    let r = p.get("/api/admin/estadisticas").await.json();
    for campo in ["escuelas", "estudiantes", "tachos", "grupos"] {
        assert!(r[campo].as_i64().unwrap() >= 0, "{campo}");
    }
    let ranking = r["rankingEscuelas"].as_array().unwrap();
    assert!(ranking.iter().any(|e| e["id"] == p.escuela));
    assert!(
        ranking
            .windows(2)
            .all(|w| w[0]["reciclajes"].as_i64() >= w[1]["reciclajes"].as_i64())
    );

    let r = p.get("/api/admin/hora-servidor").await.json();
    let utc = r["utc"].as_str().unwrap();
    let local = r["local"].as_str().unwrap();
    assert!(utc.ends_with('Z') && !local.ends_with('Z'), "{r}");
    assert_eq!(r["zona"], p.estado.config.zona.name());
    p.limpiar().await;
}

#[tokio::test]
async fn las_consultas_se_planifican_con_los_valores_de_cada_pedido() {
    let estado = comun::estado().await;
    let modo: String = sqlx::query_scalar("SHOW plan_cache_mode")
        .fetch_one(&estado.pool)
        .await
        .unwrap();
    assert_eq!(modo, "force_custom_plan");
}
