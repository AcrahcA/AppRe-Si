//! Racha diaria: días hábiles consecutivos (lunes a viernes) con al menos un canje.
//! Las "vidas de racha" cubren días hábiles perdidos (misma regla que `RachaService.cs`).

use chrono::{Datelike, NaiveDate, Weekday};

fn es_habil(dia: NaiveDate) -> bool {
    !matches!(dia.weekday(), Weekday::Sat | Weekday::Sun)
}

/// Días hábiles que hay estrictamente entre `desde` y `hasta`.
fn dias_habiles_entre(desde: NaiveDate, hasta: NaiveDate) -> i32 {
    desde
        .iter_days()
        .skip(1)
        .take_while(|d| *d < hasta)
        .filter(|d| es_habil(*d))
        .count() as i32
}

/// Racha vigente a la fecha: 0 si ya se cortó y no alcanzan las vidas.
pub fn racha_vigente(
    ultimo_dia: Option<NaiveDate>,
    racha_actual: i32,
    vidas: i32,
    hoy: NaiveDate,
) -> i32 {
    let Some(ultimo) = ultimo_dia else {
        return 0;
    };
    if dias_habiles_entre(ultimo, hoy) <= vidas {
        racha_actual
    } else {
        0
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn dia(d: u32) -> NaiveDate {
        // diciembre de 2026: el 14 es lunes
        NaiveDate::from_ymd_opt(2026, 12, d).unwrap()
    }

    #[test]
    fn sin_actividad_la_racha_es_cero() {
        assert_eq!(racha_vigente(None, 5, 2, dia(18)), 0);
    }

    #[test]
    fn el_fin_de_semana_no_corta_la_racha() {
        // viernes 11 -> lunes 14: no hay días hábiles perdidos en el medio
        assert_eq!(racha_vigente(Some(dia(11)), 4, 0, dia(14)), 4);
    }

    #[test]
    fn un_dia_habil_perdido_corta_si_no_hay_vidas() {
        // lunes 14 -> miércoles 16: se perdió el martes
        assert_eq!(racha_vigente(Some(dia(14)), 4, 0, dia(16)), 0);
        assert_eq!(racha_vigente(Some(dia(14)), 4, 1, dia(16)), 4);
    }

    #[test]
    fn mismo_dia_o_dia_siguiente_mantienen_la_racha() {
        assert_eq!(racha_vigente(Some(dia(14)), 3, 0, dia(14)), 3);
        assert_eq!(racha_vigente(Some(dia(14)), 3, 0, dia(15)), 3);
    }
}
