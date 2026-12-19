//! Datos iniciales al arrancar, después de las migraciones (`Seeder.cs` de C#), con las mismas condiciones:
//! - los tres avatares de base, sólo si no hay ningún avatar;
//! - el administrador `ADMIN_USERNAME` con la contraseña `ADMIN_PASSWORD`, sólo si esa variable no está vacía
//!   y el usuario no existe (nunca cambia la contraseña de uno que ya existe);
//! - con `SEED_DEMO_DATA=true`, una escuela de prueba con cursos, recreos y tachos, sólo si no hay escuelas.
//!
//! Sobre una base con datos (como producción) no hace nada. Cada grupo se guarda en una transacción, como
//! el `SaveChanges` de EF Core, y en el mismo orden (así los ids salen iguales).

use chrono::{NaiveTime, Utc};
use sqlx::{Connection, PgConnection, PgPool};
use thiserror::Error;

use crate::config::Config;
use crate::repositories::avatares::{self, DatosAvatar};
use crate::repositories::recreos::{self, DatosRecreo};
use crate::repositories::tachos::{self, DatosTacho};
use crate::repositories::{escuelas, usuarios};
use crate::services::contrasena;

#[derive(Debug, Error)]
pub enum ErrorSemillas {
    #[error("{0}")]
    Base(#[from] sqlx::Error),
    #[error("no se pudo calcular el hash de ADMIN_PASSWORD")]
    Contrasena,
}

/// Qué se cargó en este arranque.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Cargados {
    pub avatares: bool,
    pub administrador: bool,
    pub escuela_demo: bool,
}

/// (nombre, clave, clase, descripción, nombres de las 4 etapas); todos cuestan 500 XP.
const AVATARES: [(&str, &str, &str, &str, [&str; 4]); 3] = [
    (
        "Tomate",
        "tomate",
        "Verdura",
        "Crece con cada botella que separás.",
        ["Brote", "Hoja", "Flor", "Fruto"],
    ),
    (
        "Mariposa",
        "mariposa",
        "Insecto",
        "De oruga a mariposa separando residuos.",
        ["Huevo", "Oruga", "Crisálida", "Mariposa"],
    ),
    (
        "Hornero",
        "hornero",
        "Animal",
        "Construye su nido con lo que separás.",
        ["Huevo", "Pichón", "Juvenil", "Hornero"],
    ),
];

const CURSOS: [&str; 5] = ["5° 1°", "5° 2°", "6° 1°", "6° 2°", "7° 1°"];

/// Los días de un recreo si no se dicen (lunes a viernes, como el modelo de C#) y todos los días.
const LUNES_A_VIERNES: [i32; 5] = [1, 2, 3, 4, 5];
const TODOS_LOS_DIAS: [i32; 7] = [0, 1, 2, 3, 4, 5, 6];

/// (nombre, turno, modalidad, inicio, fin, días).
type RecreoDemo = (
    &'static str,
    &'static str,
    &'static str,
    (u32, u32),
    (u32, u32),
    &'static [i32],
);

const RECREOS: [RecreoDemo; 5] = [
    (
        "1er recreo",
        "Manana",
        "Normal",
        (9, 20),
        (9, 35),
        &LUNES_A_VIERNES,
    ),
    (
        "2do recreo",
        "Manana",
        "Normal",
        (11, 0),
        (11, 15),
        &LUNES_A_VIERNES,
    ),
    (
        "Recreo de taller",
        "Tarde",
        "Taller",
        (15, 30),
        (15, 50),
        &LUNES_A_VIERNES,
    ),
    // Ventana siempre abierta para probar la app en desarrollo
    (
        "Recreo de prueba (demo)",
        "Manana",
        "Normal",
        (0, 0),
        (23, 59),
        &TODOS_LOS_DIAS,
    ),
    (
        "Recreo de prueba (demo)",
        "Tarde",
        "Normal",
        (0, 0),
        (23, 59),
        &TODOS_LOS_DIAS,
    ),
];

/// (ubicación, token NFC, código QR).
const TACHOS: [(&str, &str, &str); 2] = [
    ("Patio central", "NFC-DEMO-PATIO", "RESI-TACHO-DEMO-PATIO"),
    (
        "Pasillo planta alta",
        "NFC-DEMO-PASILLO",
        "RESI-TACHO-DEMO-PASILLO",
    ),
];

/// Carga los datos iniciales que falten.
pub async fn cargar(pool: &PgPool, config: &Config) -> Result<Cargados, ErrorSemillas> {
    let mut conexion = pool.acquire().await?;
    cargar_en(&mut conexion, config).await
}

/// Lo mismo, sobre una conexión dada (las pruebas la usan con tablas temporales).
pub async fn cargar_en(
    conexion: &mut PgConnection,
    config: &Config,
) -> Result<Cargados, ErrorSemillas> {
    let mut cargados = Cargados::default();

    if !avatares::hay_alguno(&mut *conexion).await? {
        let mut tx = conexion.begin().await?;
        for (nombre, clave, clase, descripcion, etapas) in AVATARES {
            let etapas: Vec<Option<String>> = etapas.iter().map(|e| Some(e.to_string())).collect();
            let datos = DatosAvatar {
                nombre,
                clase,
                clave,
                descripcion,
                nombres_etapas: &etapas,
                costo_desbloqueo: 500,
                activo: true,
            };
            avatares::crear(&mut *tx, &datos).await?;
        }
        tx.commit().await?;
        tracing::info!("Avatares iniciales creados");
        cargados.avatares = true;
    }

    // Como `string.IsNullOrEmpty` de C#: una contraseña de espacios también cuenta.
    if let Some(clave) = config.admin_clave.as_deref()
        && !usuarios::administrador_existe(&mut *conexion, &config.admin_usuario).await?
    {
        let hash = contrasena::hashear(clave.to_string())
            .await
            .map_err(|_| ErrorSemillas::Contrasena)?;
        usuarios::crear_administrador(
            &mut *conexion,
            &config.admin_usuario,
            "Administrador",
            &hash,
        )
        .await?;
        tracing::info!("Administrador inicial '{}' creado", config.admin_usuario);
        cargados.administrador = true;
    }

    if config.datos_demo && !escuelas::hay_alguna(&mut *conexion).await? {
        let mut tx = conexion.begin().await?;
        let escuela = escuelas::crear(
            &mut *tx,
            "Escuela Técnica Demo",
            "Av. Siempre Verde 123",
            true,
            Utc::now(),
        )
        .await?;
        for curso in CURSOS {
            escuelas::crear_curso(&mut *tx, escuela, curso).await?;
        }
        for (nombre, turno, modalidad, inicio, fin, dias) in RECREOS {
            let hora = |(h, m): (u32, u32)| NaiveTime::from_hms_opt(h, m, 0).unwrap_or_default();
            let datos = DatosRecreo {
                nombre,
                turno,
                modalidad,
                hora_inicio: hora(inicio),
                hora_fin: hora(fin),
                dias_semana: dias,
                activo: true,
            };
            recreos::crear(&mut *tx, escuela, &datos).await?;
        }
        for (ubicacion, nfc_token, qr_codigo) in TACHOS {
            let datos = DatosTacho {
                escuela_id: escuela,
                ubicacion,
                nfc_token,
                qr_codigo,
                activo: true,
            };
            tachos::crear(&mut *tx, &datos).await?;
        }
        tx.commit().await?;
        tracing::info!("Escuela demo creada");
        cargados.escuela_demo = true;
    }

    Ok(cargados)
}
