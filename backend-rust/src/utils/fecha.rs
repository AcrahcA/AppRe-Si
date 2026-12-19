//! Fechas con el mismo formato JSON que System.Text.Json de .NET, para que la app y el panel
//! las lean igual que antes:
//! - fecha UTC: `2026-12-18T14:46:42.621866Z` (fracción de hasta 7 dígitos, sin ceros al final, y sin
//!   fracción si es cero);
//! - fecha y hora local, sin zona (un `DateTime` "Unspecified" de .NET): `2026-12-18T11:46:42.621866`;
//! - hora del día (`TimeOnly`): `10:30:00`, o `16:39:43.5424570` (7 dígitos) si tiene fracción;
//! - fecha sin hora: `2026-12-18`.

use chrono::{DateTime, NaiveDate, NaiveDateTime, NaiveTime, Timelike, Utc};
use serde::Serializer;
use serde::de::{self, Deserialize, Deserializer};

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

/// Una hora del día (`TimeOnly`) leída como System.Text.Json: "h:m", "h:m:s" o "h:m:s.fffffff" (de 1 a 7
/// decimales), sin espacios, signo ni días; horas hasta 23, minutos y segundos hasta 59. Cada parte puede
/// tener ceros adelante ("008:00").
pub fn hora_de_texto(texto: &str) -> Option<NaiveTime> {
    let b = texto.as_bytes();
    if !(3..=96).contains(&b.len())
        || !b[0].is_ascii_digit()
        || !b[b.len() - 1].is_ascii_digit()
        || b[b.iter().position(|&c| c == b'.' || c == b':')?] != b':'
    {
        return None;
    }
    let numero = |parte: &str| {
        (!parte.is_empty() && parte.bytes().all(|c| c.is_ascii_digit()))
            .then(|| parte.parse::<u32>().ok())
            .flatten()
    };
    let (reloj, fraccion) = match texto.split_once('.') {
        Some((reloj, fraccion)) => (reloj, Some(fraccion)),
        None => (texto, None),
    };
    let (h, m, s) = match reloj.split(':').collect::<Vec<_>>()[..] {
        [h, m] if fraccion.is_none() => (numero(h)?, numero(m)?, 0),
        [h, m, s] => (numero(h)?, numero(m)?, numero(s)?),
        _ => return None,
    };
    let ticks = match fraccion {
        None => 0,
        Some(f) if (1..=7).contains(&f.len()) => numero(&format!("{f:0<7}"))?,
        Some(_) => return None,
    };
    if h > 23 || m > 59 || s > 59 {
        return None;
    }
    NaiveTime::from_hms_nano_opt(h, m, s, ticks * 100)
}

/// Para `#[serde(deserialize_with = "fecha::deserializar_hora")]`: sólo un texto con una hora válida
/// (un número o `null` no sirven, como en System.Text.Json).
pub fn deserializar_hora<'de, D: Deserializer<'de>>(d: D) -> Result<NaiveTime, D::Error> {
    let texto = String::deserialize(d)?;
    hora_de_texto(&texto)
        .ok_or_else(|| de::Error::invalid_value(de::Unexpected::Str(&texto), &"una hora hh:mm:ss"))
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
    fn horas_como_time_only_de_system_text_json() {
        let h = |t: &str| hora_de_texto(t).map(|x| texto_hora(&x));
        assert_eq!(h("08:30").as_deref(), Some("08:30:00"));
        assert_eq!(h("8:5").as_deref(), Some("08:05:00"));
        assert_eq!(h("23:59:59").as_deref(), Some("23:59:59"));
        assert_eq!(h("08:00:00.5").as_deref(), Some("08:00:00.5000000"));
        assert_eq!(h("08:00:00.1234567").as_deref(), Some("08:00:00.1234567"));
        assert_eq!(h("008:00").as_deref(), Some("08:00:00"));
        for malo in [
            "24:00",
            "08:60",
            "08:00:60",
            "1.08:00",
            " 08:00",
            "08:00 ",
            "-08:00",
            "08",
            "0800",
            "8:",
            "8::00",
            "08:00.5",
            "08:00:00.12345678",
            "08:00:00:00",
            "a8:00",
            "",
        ] {
            assert_eq!(hora_de_texto(malo), None, "{malo:?}");
        }
    }

    #[test]
    fn ahora_local_usa_ticks_de_100_ns() {
        let ahora = ahora_local(chrono_tz::America::Argentina::Buenos_Aires);
        assert_eq!(ahora.nanosecond() % 100, 0);
    }
}
