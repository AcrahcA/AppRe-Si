use chrono::Utc;
use sqlx::PgPool;

use crate::database;
use crate::dtos::salud::RespuestaSalud;

/// Estado de la API y de la conexión a la base (sirve para detectar un Supabase pausado).
pub async fn estado(pool: &PgPool) -> RespuestaSalud {
    let ok = database::puede_conectar(pool).await;
    RespuestaSalud {
        ok,
        base_de_datos: if ok { "conectada" } else { "sin conexión" },
        hora: Utc::now(),
    }
}
