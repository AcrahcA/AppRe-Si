//! Pruebas de los datos iniciales (`services::semillas`, el `Seeder` de C#).
//!
//! Las condiciones de los datos iniciales son "si la tabla está vacía", y la base de pruebas tiene datos (que
//! nunca se borran). Por eso la prueba usa una conexión propia con tablas temporales del mismo nombre: en
//! PostgreSQL las temporales tapan a las de verdad sólo en esa conexión, así que nada de lo que hace la
//! prueba llega a las tablas reales. Al cerrar la conexión, las temporales desaparecen.

mod comun;

use chrono::{NaiveTime, Utc};
use resi_api::database;
use resi_api::services::semillas::{self, Cargados};
use sqlx::Row;
use sqlx::pool::PoolConnection;
use sqlx::postgres::Postgres;

/// Una conexión nueva (sin consultas preparadas sobre las tablas reales) con las tablas temporales.
async fn conexion_aislada() -> PoolConnection<Postgres> {
    let config = comun::config();
    // las migraciones, para que las tablas reales existan (las temporales copian su forma)
    comun::pool(&config).await;
    let pool = database::conectar(&config.base).await.unwrap();
    let mut conexion = pool.acquire().await.unwrap();
    sqlx::raw_sql(
        r#"CREATE TEMP TABLE "Avatares" (LIKE public."Avatares" INCLUDING ALL);
           CREATE TEMP TABLE "Administradores" (LIKE public."Administradores" INCLUDING ALL);
           CREATE TEMP TABLE "Escuelas" (LIKE public."Escuelas" INCLUDING ALL);
           CREATE TEMP TABLE "Cursos" (LIKE public."Cursos" INCLUDING ALL);
           CREATE TEMP TABLE "Recreos" (LIKE public."Recreos" INCLUDING ALL);
           CREATE TEMP TABLE "Tachos" (LIKE public."Tachos" INCLUDING ALL);"#,
    )
    .execute(&mut *conexion)
    .await
    .unwrap();
    conexion
}

#[tokio::test]
async fn carga_lo_que_falta_una_sola_vez() {
    let mut conexion = conexion_aislada().await;
    let usuario = comun::unico("admin_inicial");
    let mut config = comun::config();
    config.admin_usuario = usuario.clone();
    config.admin_clave = Some("clave-inicial".into());
    config.datos_demo = true;

    let cargados = semillas::cargar_en(&mut conexion, &config).await.unwrap();
    assert_eq!(
        cargados,
        Cargados {
            avatares: true,
            administrador: true,
            escuela_demo: true
        }
    );

    // todo quedó en las temporales de esta conexión
    let temporales: i64 = sqlx::query_scalar(
        r#"SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.oid = pg_my_temp_schema() AND c.relname = 'Avatares'"#,
    )
    .fetch_one(&mut *conexion)
    .await
    .unwrap();
    assert_eq!(temporales, 1);

    let avatares = sqlx::query(
        r#"SELECT "Nombre", "Clave", "Clase", "Descripcion", "NombresEtapas", "CostoDesbloqueo", "Activo"
           FROM pg_temp."Avatares" ORDER BY "Id""#,
    )
    .fetch_all(&mut *conexion)
    .await
    .unwrap();
    let resumen: Vec<(String, String, String, Vec<String>, i32, bool)> = avatares
        .iter()
        .map(|f| {
            (
                f.get("Nombre"),
                f.get("Clave"),
                f.get("Clase"),
                f.get("NombresEtapas"),
                f.get("CostoDesbloqueo"),
                f.get("Activo"),
            )
        })
        .collect();
    let etapas = |e: [&str; 4]| e.iter().map(|s| s.to_string()).collect::<Vec<_>>();
    assert_eq!(
        resumen,
        vec![
            (
                "Tomate".into(),
                "tomate".into(),
                "Verdura".into(),
                etapas(["Brote", "Hoja", "Flor", "Fruto"]),
                500,
                true
            ),
            (
                "Mariposa".into(),
                "mariposa".into(),
                "Insecto".into(),
                etapas(["Huevo", "Oruga", "Crisálida", "Mariposa"]),
                500,
                true
            ),
            (
                "Hornero".into(),
                "hornero".into(),
                "Animal".into(),
                etapas(["Huevo", "Pichón", "Juvenil", "Hornero"]),
                500,
                true
            ),
        ]
    );
    assert_eq!(
        avatares[0].get::<String, _>("Descripcion"),
        "Crece con cada botella que separás."
    );

    let admin = sqlx::query(
        r#"SELECT "Username", "Nombre", "PasswordHash" FROM pg_temp."Administradores""#,
    )
    .fetch_one(&mut *conexion)
    .await
    .unwrap();
    assert_eq!(admin.get::<String, _>("Username"), usuario);
    assert_eq!(admin.get::<String, _>("Nombre"), "Administrador");
    let hash: String = admin.get("PasswordHash");
    assert!(hash.starts_with("$2a$11$"), "{hash}");
    assert!(bcrypt::verify("clave-inicial", &hash).unwrap());

    let escuela = sqlx::query(
        r#"SELECT "Id", "Nombre", "Direccion", "Activa", "CreadaEn" FROM pg_temp."Escuelas""#,
    )
    .fetch_one(&mut *conexion)
    .await
    .unwrap();
    let escuela_id: i32 = escuela.get("Id");
    assert_eq!(escuela.get::<String, _>("Nombre"), "Escuela Técnica Demo");
    assert_eq!(
        escuela.get::<String, _>("Direccion"),
        "Av. Siempre Verde 123"
    );
    assert!(escuela.get::<bool, _>("Activa"));
    let creada: chrono::DateTime<Utc> = escuela.get("CreadaEn");
    assert!((Utc::now() - creada).num_seconds().abs() < 60);

    let cursos: Vec<String> = sqlx::query_scalar(
        r#"SELECT "Nombre" FROM pg_temp."Cursos" WHERE "EscuelaId" = $1 ORDER BY "Id""#,
    )
    .bind(escuela_id)
    .fetch_all(&mut *conexion)
    .await
    .unwrap();
    assert_eq!(cursos, ["5° 1°", "5° 2°", "6° 1°", "6° 2°", "7° 1°"]);

    let recreos = sqlx::query(
        r#"SELECT "Nombre", "Turno", "Modalidad", "HoraInicio", "HoraFin", "DiasSemana", "Activo"
           FROM pg_temp."Recreos" WHERE "EscuelaId" = $1 ORDER BY "Id""#,
    )
    .bind(escuela_id)
    .fetch_all(&mut *conexion)
    .await
    .unwrap();
    let hora = |h, m| NaiveTime::from_hms_opt(h, m, 0).unwrap();
    /// Nombre, turno, modalidad, inicio, fin, días y si está activo.
    type Recreo = (String, String, String, NaiveTime, NaiveTime, Vec<i32>, bool);
    let resumen: Vec<Recreo> = recreos
        .iter()
        .map(|f| {
            (
                f.get("Nombre"),
                f.get("Turno"),
                f.get("Modalidad"),
                f.get("HoraInicio"),
                f.get("HoraFin"),
                f.get("DiasSemana"),
                f.get("Activo"),
            )
        })
        .collect();
    let semana = vec![1, 2, 3, 4, 5];
    let todos = vec![0, 1, 2, 3, 4, 5, 6];
    assert_eq!(
        resumen,
        vec![
            (
                "1er recreo".into(),
                "Manana".into(),
                "Normal".into(),
                hora(9, 20),
                hora(9, 35),
                semana.clone(),
                true
            ),
            (
                "2do recreo".into(),
                "Manana".into(),
                "Normal".into(),
                hora(11, 0),
                hora(11, 15),
                semana.clone(),
                true
            ),
            (
                "Recreo de taller".into(),
                "Tarde".into(),
                "Taller".into(),
                hora(15, 30),
                hora(15, 50),
                semana,
                true
            ),
            (
                "Recreo de prueba (demo)".into(),
                "Manana".into(),
                "Normal".into(),
                hora(0, 0),
                hora(23, 59),
                todos.clone(),
                true
            ),
            (
                "Recreo de prueba (demo)".into(),
                "Tarde".into(),
                "Normal".into(),
                hora(0, 0),
                hora(23, 59),
                todos,
                true
            ),
        ]
    );

    let tachos: Vec<(String, String, String, bool)> = sqlx::query_as(
        r#"SELECT "Ubicacion", "NfcToken", "QrCodigo", "Activo" FROM pg_temp."Tachos"
           WHERE "EscuelaId" = $1 ORDER BY "Id""#,
    )
    .bind(escuela_id)
    .fetch_all(&mut *conexion)
    .await
    .unwrap();
    assert_eq!(
        tachos,
        vec![
            (
                "Patio central".into(),
                "NFC-DEMO-PATIO".into(),
                "RESI-TACHO-DEMO-PATIO".into(),
                true
            ),
            (
                "Pasillo planta alta".into(),
                "NFC-DEMO-PASILLO".into(),
                "RESI-TACHO-DEMO-PASILLO".into(),
                true
            ),
        ]
    );

    // la segunda vez no hay nada que cargar, y al administrador que ya existe no se le cambia la contraseña
    config.admin_clave = Some("otra-clave".into());
    let otra_vez = semillas::cargar_en(&mut conexion, &config).await.unwrap();
    assert_eq!(otra_vez, Cargados::default());
    let hash_despues: String =
        sqlx::query_scalar(r#"SELECT "PasswordHash" FROM pg_temp."Administradores""#)
            .fetch_one(&mut *conexion)
            .await
            .unwrap();
    assert_eq!(hash_despues, hash);
    let avatares: i64 = sqlx::query_scalar(r#"SELECT count(*) FROM pg_temp."Avatares""#)
        .fetch_one(&mut *conexion)
        .await
        .unwrap();
    assert_eq!(avatares, 3);

    conexion.close().await.unwrap();
}

#[tokio::test]
async fn sin_contrasena_ni_datos_demo_solo_los_avatares() {
    let mut conexion = conexion_aislada().await;
    let mut config = comun::config();
    config.admin_usuario = comun::unico("admin_sin_clave");
    config.admin_clave = None;
    config.datos_demo = false;

    let cargados = semillas::cargar_en(&mut conexion, &config).await.unwrap();
    assert_eq!(
        cargados,
        Cargados {
            avatares: true,
            administrador: false,
            escuela_demo: false
        }
    );
    let (admins, escuelas): (i64, i64) = sqlx::query_as(
        r#"SELECT (SELECT count(*) FROM pg_temp."Administradores"), (SELECT count(*) FROM pg_temp."Escuelas")"#,
    )
    .fetch_one(&mut *conexion)
    .await
    .unwrap();
    assert_eq!((admins, escuelas), (0, 0));
    conexion.close().await.unwrap();
}
