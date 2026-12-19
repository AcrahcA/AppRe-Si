//! Fechas con el mismo formato JSON que System.Text.Json de .NET, para que la app y el panel
//! las lean igual que antes:
//! - fecha UTC: `2026-12-18T14:46:42.621866Z` (fracción de hasta 7 dígitos, sin ceros al final, y sin
//!   fracción si es cero);
//! - fecha y hora local, sin zona (un `DateTime` "Unspecified" de .NET): `2026-12-18T11:46:42.621866`;
//! - hora del día (`TimeOnly`): `10:30:00`, o `16:39:43.5424570` (7 dígitos) si tiene fracción;
//! - fecha sin hora: `2026-12-18`.

use chrono::{DateTime, NaiveDate, NaiveDateTime, NaiveTime, Timelike, Utc};
use serde::Serializer;

/// `.fffffff` de .NET: ticks de 100 ns, sin ceros al final; vacío si no hay fracción.
fn fraccion(nanos: u32) -> String {
    let ticks = nanos % 1_000_000_000 / 100;
    if ticks == 0 {
        String::new()
    } else {
        let digitos = format!("{ticks:07}");
        format!(".{}", digitos.trim_end_matches('0'))
    }
}

/// Texto de una fecha UTC como lo escribe .NET.
pub fn texto(fecha: &DateTime<Utc>) -> String {
    format!(
        "{}{}Z",
        fecha.format("%Y-%m-%dT%H:%M:%S"),
        fraccion(fecha.nanosecond())
    )
}

/// Texto de una fecha y hora local sin zona, como escribe .NET un `DateTime` "Unspecified".
pub fn texto_local(fecha: &NaiveDateTime) -> String {
    format!(
        "{}{}",
        fecha.format("%Y-%m-%dT%H:%M:%S"),
        fraccion(fecha.nanosecond())
    )
}

/// Texto de una hora del día como escribe .NET un `TimeOnly` (formato "c" de TimeSpan): la fracción,
/// si la hay, va con sus 7 dígitos (sin recortar ceros).
pub fn texto_hora(hora: &NaiveTime) -> String {
    let ticks = hora.nanosecond() % 1_000_000_000 / 100;
    if ticks == 0 {
        hora.format("%H:%M:%S").to_string()
    } else {
        format!("{}.{ticks:07}", hora.format("%H:%M:%S"))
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

/// Para `#[serde(serialize_with = "fecha::serializar_local")]`.
pub fn serializar_local<S: Serializer>(fecha: &NaiveDateTime, s: S) -> Result<S::Ok, S::Error> {
    s.serialize_str(&texto_local(fecha))
}

/// Para `#[serde(serialize_with = "fecha::serializar_hora")]`.
pub fn serializar_hora<S: Serializer>(hora: &NaiveTime, s: S) -> Result<S::Ok, S::Error> {
    s.serialize_str(&texto_hora(hora))
}

/// La hora actual en UTC con la precisión de `DateTime.UtcNow` en .NET (100 ns).
pub fn ahora_utc() -> DateTime<Utc> {
    let ahora = Utc::now();
    ahora
        .with_nanosecond(ahora.nanosecond() / 100 * 100)
        .unwrap_or(ahora)
}

/// Hora local de la escuela (como `AppConfig.AhoraLocal()` en C#), con la precisión de .NET (100 ns).
pub fn ahora_local(zona: chrono_tz::Tz) -> NaiveDateTime {
    let ahora = Utc::now().with_timezone(&zona).naive_local();
    ahora
        .with_nanosecond(ahora.nanosecond() / 100 * 100)
        .unwrap_or(ahora)
}

/// La fecha de hoy en la zona horaria de la escuela (la racha cuenta días de esa zona, no de UTC).
pub fn hoy_local(zona: chrono_tz::Tz) -> NaiveDate {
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

    #[test]
    fn fecha_local_sin_zona_y_hora_del_dia() {
        let local = fecha(621_866_000).naive_utc();
        assert_eq!(texto_local(&local), "2026-12-18T14:46:42.621866");
        assert_eq!(texto_local(&fecha(0).naive_utc()), "2026-12-18T14:46:42");

        let hora = NaiveTime::from_hms_opt(10, 30, 0).unwrap();
        assert_eq!(texto_hora(&hora), "10:30:00");
        // valor real devuelto por la API de C# en /api/me/dashboard
        let hora = NaiveTime::from_hms_nano_opt(16, 39, 43, 542_457_000).unwrap();
        assert_eq!(texto_hora(&hora), "16:39:43.5424570");
    }

    #[test]
    fn ahora_local_usa_ticks_de_100_ns() {
        let ahora = ahora_local(chrono_tz::America::Argentina::Buenos_Aires);
        assert_eq!(ahora.nanosecond() % 100, 0);
    }
}
