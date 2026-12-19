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

/// Máximo de vidas de racha acumuladas. Se gana una cada 5 días de racha.
pub const MAX_VIDAS: i32 = 3;

/// La racha guardada de un alumno.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Racha {
    pub actual: i32,
    pub maxima: i32,
    pub vidas: i32,
    pub ultimo_dia: Option<NaiveDate>,
}

/// Suma la actividad de `hoy` (un canje) a la racha: una vez por día; los días hábiles perdidos se
/// cubren con vidas y, si no alcanzan, la racha vuelve a empezar.
pub fn registrar_actividad(r: &mut Racha, hoy: NaiveDate) {
    if r.ultimo_dia == Some(hoy) {
        return;
    }
    match r.ultimo_dia {
        None => r.actual = 1,
        Some(ultimo) => {
            let perdidos = dias_habiles_entre(ultimo, hoy);
            if perdidos == 0 {
                r.actual += 1;
            } else if perdidos <= r.vidas {
                r.vidas -= perdidos;
                r.actual += 1;
            } else {
                r.actual = 1;
            }
        }
    }
    if r.actual % 5 == 0 && r.vidas < MAX_VIDAS {
        r.vidas += 1;
    }
    r.maxima = r.maxima.max(r.actual);
    r.ultimo_dia = Some(hoy);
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

    fn racha(actual: i32, maxima: i32, vidas: i32, ultimo: Option<u32>) -> Racha {
        Racha {
            actual,
            maxima,
            vidas,
            ultimo_dia: ultimo.map(dia),
        }
    }

    fn registrar(mut r: Racha, hoy: u32) -> Racha {
        registrar_actividad(&mut r, dia(hoy));
        r
    }

    #[test]
    fn la_primera_actividad_empieza_la_racha() {
        assert_eq!(
            registrar(racha(0, 0, 0, None), 14),
            racha(1, 1, 0, Some(14))
        );
    }

    #[test]
    fn dos_canjes_el_mismo_dia_cuentan_una_vez() {
        assert_eq!(
            registrar(racha(3, 7, 1, Some(14)), 14),
            racha(3, 7, 1, Some(14))
        );
    }

    #[test]
    fn dias_seguidos_y_fin_de_semana_suman() {
        assert_eq!(
            registrar(racha(2, 2, 0, Some(14)), 15),
            racha(3, 3, 0, Some(15))
        );
        // viernes 11 -> lunes 14
        assert_eq!(
            registrar(racha(2, 9, 0, Some(11)), 14),
            racha(3, 9, 0, Some(14))
        );
    }

    #[test]
    fn las_vidas_cubren_dias_perdidos_y_si_no_alcanzan_se_reinicia() {
        // lunes 14 -> jueves 17: se perdieron martes y miércoles
        assert_eq!(
            registrar(racha(3, 3, 2, Some(14)), 17),
            racha(4, 4, 0, Some(17))
        );
        assert_eq!(
            registrar(racha(3, 6, 1, Some(14)), 17),
            racha(1, 6, 1, Some(17))
        );
    }

    #[test]
    fn cada_cinco_dias_se_gana_una_vida_hasta_tres() {
        assert_eq!(
            registrar(racha(4, 4, 0, Some(14)), 15),
            racha(5, 5, 1, Some(15))
        );
        assert_eq!(
            registrar(racha(9, 9, 3, Some(14)), 15),
            racha(10, 10, 3, Some(15))
        );
    }
}
