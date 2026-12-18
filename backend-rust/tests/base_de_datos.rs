//! Pruebas de conexión a PostgreSQL y de las migraciones.

mod comun;

use resi_api::config::ConfigBase;
use resi_api::database;

#[tokio::test]
async fn conecta_a_postgresql_local() {
    let config = comun::config();
    let pool = comun::pool(&config).await;
    let version: String = sqlx::query_scalar("SELECT version()")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(version.starts_with("PostgreSQL"));
    assert!(database::puede_conectar(&pool).await);
}

#[tokio::test]
async fn el_pool_respeta_el_maximo_configurado() {
    let config = comun::config();
    let pool = comun::pool(&config).await;
    assert_eq!(
        pool.options().get_max_connections(),
        config.base.max_conexiones
    );
}

#[tokio::test]
async fn las_migraciones_se_pueden_aplicar_varias_veces() {
    let config = comun::config();
    let pool = comun::pool(&config).await;
    database::migrar(&pool).await.unwrap();
    database::migrar(&pool).await.unwrap();

    let aplicadas: Vec<(i64, bool)> =
        sqlx::query_as("SELECT version, success FROM _sqlx_migrations ORDER BY version")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(aplicadas, vec![(1, true), (2, true)]);
}

#[tokio::test]
async fn el_esquema_es_el_del_backend_original() {
    let config = comun::config();
    let pool = comun::pool(&config).await;

    let tablas: Vec<String> = sqlx::query_scalar(
        "SELECT table_name::text FROM information_schema.tables
         WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
           AND table_name NOT IN ('_sqlx_migrations', '__EFMigrationsHistory')
         ORDER BY table_name",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        tablas,
        [
            "Administradores",
            "Avatares",
            "Cursos",
            "Entregas",
            "Escuelas",
            "EstudianteAvatares",
            "Estudiantes",
            "GrupoMiembros",
            "Grupos",
            "Mensajes",
            "Recreos",
            "Tachos",
        ]
    );

    // Relaciones con su regla de borrado (CASCADE o RESTRICT), como las definió EF Core
    let relaciones: Vec<(String, String)> = sqlx::query_as(
        "SELECT c.conname::text,
                CASE c.confdeltype WHEN 'c' THEN 'CASCADE' WHEN 'r' THEN 'RESTRICT' ELSE c.confdeltype::text END
         FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
         WHERE c.contype = 'f' AND n.nspname = 'public' ORDER BY 1",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    let esperadas = [
        ("FK_Cursos_Escuelas_EscuelaId", "CASCADE"),
        ("FK_Entregas_Estudiantes_EstudianteId", "RESTRICT"),
        ("FK_Entregas_Tachos_TachoId", "RESTRICT"),
        ("FK_EstudianteAvatares_Avatares_AvatarId", "RESTRICT"),
        ("FK_EstudianteAvatares_Estudiantes_EstudianteId", "CASCADE"),
        ("FK_Estudiantes_Avatares_AvatarBaseId", "RESTRICT"),
        ("FK_Estudiantes_Cursos_CursoId", "RESTRICT"),
        ("FK_Estudiantes_Escuelas_EscuelaId", "RESTRICT"),
        ("FK_GrupoMiembros_Estudiantes_EstudianteId", "CASCADE"),
        ("FK_GrupoMiembros_Grupos_GrupoId", "CASCADE"),
        ("FK_Mensajes_Estudiantes_AutorId", "CASCADE"),
        ("FK_Recreos_Escuelas_EscuelaId", "CASCADE"),
        ("FK_Tachos_Escuelas_EscuelaId", "CASCADE"),
    ];
    let esperadas: Vec<(String, String)> = esperadas
        .iter()
        .map(|(a, b)| (a.to_string(), b.to_string()))
        .collect();
    assert_eq!(relaciones, esperadas);

    // Índices únicos (usuarios, códigos de tacho, cursos por escuela, avatar por alumno)
    let unicos: Vec<String> = sqlx::query_scalar(
        "SELECT indexname::text FROM pg_indexes
         WHERE schemaname = 'public' AND indexdef LIKE 'CREATE UNIQUE INDEX \"IX_%' ORDER BY 1",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        unicos,
        [
            "IX_Administradores_Username",
            "IX_Cursos_EscuelaId_Nombre",
            "IX_EstudianteAvatares_EstudianteId_AvatarId",
            "IX_Estudiantes_Username",
            "IX_Tachos_NfcToken",
            "IX_Tachos_QrCodigo",
        ]
    );

    // La columna de la migración 0002
    let tema: Option<String> = sqlx::query_scalar(
        "SELECT data_type::text FROM information_schema.columns
         WHERE table_name = 'Estudiantes' AND column_name = 'TemaPreferido'",
    )
    .fetch_optional(&pool)
    .await
    .unwrap();
    assert_eq!(tema.as_deref(), Some("text"));
}

#[tokio::test]
async fn una_clave_incorrecta_falla_sin_reintentar() {
    let config = comun::config();
    let malo = ConfigBase {
        clave: "clave-incorrecta".into(),
        ..config.base.clone()
    };
    let inicio = std::time::Instant::now();
    assert!(database::conectar(&malo).await.is_err());
    // un error de autenticación no es "transitorio": no debe esperar reintentos
    assert!(inicio.elapsed() < std::time::Duration::from_secs(3));
}
