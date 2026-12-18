//! Pruebas de /api/public: escuelas activas con sus cursos y avatares activos, sin sesión.
//! Cada prueba crea sus propias escuelas y avatares en la base local y los borra al terminar.

mod comun;

use axum::http::StatusCode;
use comun::{get_con, pedir, unico};
use resi_api::crear_router;
use serde_json::{Value, json};
use sqlx::PgPool;

async fn escuela(pool: &PgPool, nombre: &str, activa: bool, cursos: &[&str]) -> i32 {
    let id: i32 = sqlx::query_scalar(
        r#"INSERT INTO "Escuelas" ("Nombre", "Direccion", "Activa", "CreadaEn")
           VALUES ($1, 'Calle de prueba 123', $2, now()) RETURNING "Id""#,
    )
    .bind(nombre)
    .bind(activa)
    .fetch_one(pool)
    .await
    .unwrap();
    for curso in cursos {
        sqlx::query(r#"INSERT INTO "Cursos" ("EscuelaId", "Nombre") VALUES ($1, $2)"#)
            .bind(id)
            .bind(curso)
            .execute(pool)
            .await
            .unwrap();
    }
    id
}

async fn avatar(pool: &PgPool, activo: bool) -> i32 {
    sqlx::query_scalar(
        r#"INSERT INTO "Avatares" ("Nombre", "Clase", "Descripcion", "Clave", "NombresEtapas",
                                  "CostoDesbloqueo", "Activo")
           VALUES ($1, 'Verdura', 'Avatar de prueba', 'tomate',
                   ARRAY['Semilla','Hoja','Flor','Fruto'], 500, $2)
           RETURNING "Id""#,
    )
    .bind(unico("avatar"))
    .bind(activo)
    .fetch_one(pool)
    .await
    .unwrap()
}

fn posicion(lista: &[Value], id: i32) -> Option<usize> {
    lista.iter().position(|x| x["id"] == id)
}

#[tokio::test]
async fn escuelas_activas_por_nombre_con_cursos_ordenados() {
    let estado = comun::estado().await;
    let pool = estado.pool.clone();
    let app = crear_router(estado);
    let sufijo = unico("x");

    // se insertan en desorden: la respuesta las ordena por nombre
    let b = escuela(
        &pool,
        &format!("Escuela B {sufijo}"),
        true,
        &["5° 2°", "1° 1°", "3° 1°"],
    )
    .await;
    let a = escuela(&pool, &format!("Escuela A {sufijo}"), true, &[]).await;
    let inactiva = escuela(&pool, &format!("Escuela C {sufijo}"), false, &["1° 1°"]).await;

    let r = pedir(&app, get_con("/api/public/escuelas", &[])).await;
    assert_eq!(r.estado, StatusCode::OK);
    let json = r.json();
    let lista = json.as_array().unwrap();

    let (pa, pb) = (posicion(lista, a).unwrap(), posicion(lista, b).unwrap());
    assert!(pa < pb, "las escuelas van por nombre");
    assert_eq!(posicion(lista, inactiva), None, "las inactivas no aparecen");
    assert_eq!(lista[pa]["cursos"], json!([]));

    let eb = &lista[pb];
    let mut claves: Vec<&str> = eb.as_object().unwrap().keys().map(String::as_str).collect();
    claves.sort();
    assert_eq!(claves, ["cursos", "direccion", "id", "nombre"]);
    assert_eq!(eb["direccion"], "Calle de prueba 123");
    let cursos: Vec<&str> = eb["cursos"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| c["nombre"].as_str().unwrap())
        .collect();
    assert_eq!(cursos, ["1° 1°", "3° 1°", "5° 2°"]);
    let curso = eb["cursos"][0].as_object().unwrap();
    assert_eq!(curso.keys().collect::<Vec<_>>(), ["id", "nombre"]);

    sqlx::query(r#"DELETE FROM "Escuelas" WHERE "Id" = ANY($1)"#)
        .bind(vec![a, b, inactiva])
        .execute(&pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn avatares_activos_por_id() {
    let estado = comun::estado().await;
    let pool = estado.pool.clone();
    let app = crear_router(estado);
    let activo = avatar(&pool, true).await;
    let inactivo = avatar(&pool, false).await;

    let r = pedir(&app, get_con("/api/public/avatares", &[])).await;
    assert_eq!(r.estado, StatusCode::OK);
    let json = r.json();
    let lista = json.as_array().unwrap();
    let ids: Vec<i64> = lista.iter().map(|a| a["id"].as_i64().unwrap()).collect();
    assert!(ids.windows(2).all(|w| w[0] < w[1]), "van por id");
    assert_eq!(posicion(lista, inactivo), None);

    // mismas claves, en el mismo orden, que el AvatarDto de C#
    let a = &lista[posicion(lista, activo).unwrap()];
    let claves: Vec<&str> = a.as_object().unwrap().keys().map(String::as_str).collect();
    assert_eq!(
        claves,
        [
            "id",
            "nombre",
            "clase",
            "clave",
            "descripcion",
            "nombresEtapas",
            "costoDesbloqueo"
        ]
    );
    assert_eq!(a["clase"], "Verdura");
    assert_eq!(a["clave"], "tomate");
    assert_eq!(
        a["nombresEtapas"],
        json!(["Semilla", "Hoja", "Flor", "Fruto"])
    );
    assert_eq!(a["costoDesbloqueo"], 500);

    sqlx::query(r#"DELETE FROM "Avatares" WHERE "Id" = ANY($1)"#)
        .bind(vec![activo, inactivo])
        .execute(&pool)
        .await
        .unwrap();
}
