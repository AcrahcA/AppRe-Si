//! Fechas con el mismo formato JSON que System.Text.Json de .NET, para que la app y el panel
//! las lean igual que antes: `2026-12-18T14:46:42.621866Z` (fracción de hasta 7 dígitos, sin ceros
//! al final, y sin fracción si es cero) y `2026-12-18` para las fechas sin hora.

use chrono::{DateTime, Timelike, Utc};
use serde::Serializer;

/// Texto de una fecha UTC como lo escribe .NET.
pub fn texto(fecha: &DateTime<Utc>) -> String {
    let base = fecha.format("%Y-%m-%dT%H:%M:%S").to_string();
    // .NET guarda ticks de 100 ns: 7 dígitos como máximo
    let ticks = fecha.nanosecond() % 1_000_000_000 / 100;
    if ticks == 0 {
        format!("{base}Z")
    } else {
        let fraccion = format!("{ticks:07}");
        format!("{base}.{}Z", fraccion.trim_end_matches('0'))
    }
}

/// Para `#[serde(serialize_with = "fecha::serializar")]`.
pub fn serializar<S: Serializer>(fecha: &DateTime<Utc>, s: S) -> Result<S::Ok, S::Error> {
    s.serialize_str(&texto(fecha))
}

/// Para campos opcionales: `#[serde(serialize_with = "fecha::serializar_opcional")]`.
pub fn serializar_opcional<S: Serializer>(
    fecha: &Option<DateTime<Utc>>,
    s: S,
) -> Result<S::Ok, S::Error> {
    match fecha {
        Some(f) => s.serialize_str(&texto(f)),
        None => s.serialize_none(),
    }
}

/// La fecha de hoy en la zona horaria de la escuela (la racha cuenta días de esa zona, no de UTC).
pub fn hoy_local(zona: chrono_tz::Tz) -> chrono::NaiveDate {
    Utc::now().with_timezone(&zona).date_naive()
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use chrono::TimeZone;

    fn fecha(nanos: u32) -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2026, 12, 18, 14, 46, 42).unwrap()
            + chrono::Duration::nanoseconds(nanos as i64)
    }

    #[test]
    fn igual_que_dotnet() {
        // valor real devuelto por la API de C# en /api/health
        assert_eq!(texto(&fecha(621_866_000)), "2026-12-18T14:46:42.621866Z");
        assert_eq!(texto(&fecha(0)), "2026-12-18T14:46:42Z");
        assert_eq!(texto(&fecha(500_000_000)), "2026-12-18T14:46:42.5Z");
        assert_eq!(texto(&fecha(123_456_789)), "2026-12-18T14:46:42.1234567Z");
    }
}
