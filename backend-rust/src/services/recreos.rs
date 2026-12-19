//! Estado del recreo según la hora local de la escuela (`RecreoService.cs`, regla de negocio 2).

use chrono::{Datelike, Days, NaiveDateTime, TimeDelta};

use crate::dtos::recreos::{EstadoRecreo, RecreoInfo};
use crate::errors::{ErrorApi, Resultado};
use crate::estado::EstadoApp;
use crate::models::Recreo;
use crate::repositories::{recreos, usuarios};
use crate::utils::fecha;

/// Ticks de .NET (100 ns) en un minuto.
const TICKS_POR_MINUTO: i64 = 600_000_000;

/// Minutos redondeados hacia arriba, como `Math.Ceiling(TimeSpan.TotalMinutes)` en C#.
fn minutos_hacia_arriba(d: TimeDelta) -> i32 {
    let ticks = d.num_nanoseconds().unwrap_or(i64::MAX) / 100;
    (ticks + TICKS_POR_MINUTO - 1).div_euclid(TICKS_POR_MINUTO) as i32
}

/// Día de la semana como en .NET: 0 = domingo … 6 = sábado.
fn dia_de_semana(fecha: chrono::NaiveDate) -> i32 {
    fecha.weekday().num_days_from_sunday() as i32
}

/// Estado del recreo para una escuela y un turno, a la hora actual.
pub async fn estado(app: &EstadoApp, escuela_id: i32, turno: &str) -> Resultado<EstadoRecreo> {
    let recreos = recreos::activos_de(&app.pool, escuela_id, turno).await?;
    Ok(calcular(&recreos, fecha::ahora_local(app.config.zona)))
}

/// Estado del recreo de la escuela y el turno del alumno (`GET /api/recreos/estado`).
pub async fn estado_de_alumno(app: &EstadoApp, estudiante_id: i32) -> Resultado<EstadoRecreo> {
    let alumno = usuarios::escuela_y_turno(&app.pool, estudiante_id)
        .await?
        .ok_or_else(|| {
            ErrorApi::Interno(format!("el alumno {estudiante_id} de la sesión no existe"))
        })?;
    estado(app, alumno.escuela_id, &alumno.turno).await
}

/// Calcula el estado con los recreos activos de la escuela y la hora local `ahora`. El próximo recreo
/// se busca hoy (después de la hora actual) y en los 7 días siguientes.
pub fn calcular(recreos: &[Recreo], ahora: NaiveDateTime) -> EstadoRecreo {
    let hora = ahora.time();
    let fecha = ahora.date();
    let mut ordenados: Vec<&Recreo> = recreos.iter().collect();
    ordenados.sort_by_key(|r| r.hora_inicio); // estable, como OrderBy de LINQ

    let del_dia = |dia: i32| {
        ordenados
            .iter()
            .copied()
            .filter(move |r| r.dias_semana.contains(&dia))
    };
    let hoy: Vec<&Recreo> = del_dia(dia_de_semana(fecha)).collect();

    let actual = hoy
        .iter()
        .find(|r| hora >= r.hora_inicio && hora < r.hora_fin);
    let transcurridos = hoy.iter().filter(|r| hora >= r.hora_inicio).count();

    let proximo = (0..8u64).find_map(|d| {
        let dia = fecha + Days::new(d);
        del_dia(dia_de_semana(dia))
            .find(|r| d > 0 || r.hora_inicio > hora)
            .map(|r| (r, minutos_hacia_arriba(dia.and_time(r.hora_inicio) - ahora)))
    });

    EstadoRecreo {
        activo: actual.is_some(),
        recreo_actual: actual.map(|r| RecreoInfo::desde(r)),
        proximo: proximo.map(|(r, _)| RecreoInfo::desde(r)),
        minutos_para_proximo: proximo.map(|(_, m)| m),
        minutos_restantes: actual.map(|r| minutos_hacia_arriba(r.hora_fin - hora)),
        recreos_hoy: hoy.len() as i32,
        recreos_transcurridos_hoy: transcurridos as i32,
        hora_servidor: ahora,
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use chrono::{NaiveDate, NaiveTime};

    fn hora(h: u32, m: u32) -> NaiveTime {
        NaiveTime::from_hms_opt(h, m, 0).unwrap()
    }

    /// Diciembre de 2026: el 14 es lunes y el 18 es viernes.
    fn momento(dia: u32, h: u32, m: u32, s: u32) -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, 12, dia)
            .unwrap()
            .and_hms_opt(h, m, s)
            .unwrap()
    }

    fn recreo(id: i32, inicio: NaiveTime, fin: NaiveTime, dias: &[i32]) -> Recreo {
        Recreo {
            id,
            escuela_id: 1,
            nombre: format!("Recreo {id}"),
            turno: "Manana".into(),
            modalidad: if id == 2 { "Taller" } else { "Normal" }.into(),
            hora_inicio: inicio,
            hora_fin: fin,
            dias_semana: dias.to_vec(),
            activo: true,
        }
    }

    const HABILES: &[i32] = &[1, 2, 3, 4, 5];

    fn dos_recreos() -> Vec<Recreo> {
        // desordenados a propósito: el cálculo los ordena por hora de inicio
        vec![
            recreo(2, hora(12, 0), hora(12, 10), HABILES),
            recreo(1, hora(10, 15), hora(10, 30), HABILES),
        ]
    }

    #[test]
    fn recreo_en_curso_con_minutos_redondeados_hacia_arriba() {
        let e = calcular(&dos_recreos(), momento(18, 10, 20, 30));
        assert!(e.activo);
        assert_eq!(e.recreo_actual.as_ref().unwrap().id, 1);
        assert_eq!(e.minutos_restantes, Some(10)); // quedan 9,5 minutos
        let proximo = e.proximo.unwrap();
        assert_eq!(proximo.id, 2);
        assert_eq!(proximo.modalidad, crate::models::ModalidadRecreo::Taller);
        assert_eq!(e.minutos_para_proximo, Some(100)); // faltan 99,5 minutos
        assert_eq!((e.recreos_hoy, e.recreos_transcurridos_hoy), (2, 1));
        assert_eq!(e.hora_servidor, momento(18, 10, 20, 30));
    }

    #[test]
    fn limites_del_recreo() {
        // justo al empezar: está en curso, cuenta como transcurrido y no es "el próximo"
        let e = calcular(&dos_recreos(), momento(18, 10, 15, 0));
        assert!(e.activo);
        assert_eq!(e.minutos_restantes, Some(15));
        assert_eq!(e.proximo.unwrap().id, 2);
        assert_eq!(e.recreos_transcurridos_hoy, 1);
        // justo al terminar: ya no está en curso
        let e = calcular(&dos_recreos(), momento(18, 10, 30, 0));
        assert!(!e.activo);
        assert_eq!((e.recreo_actual, e.minutos_restantes), (None, None));
    }

    #[test]
    fn el_viernes_despues_del_ultimo_recreo_el_proximo_es_el_lunes() {
        let e = calcular(&dos_recreos(), momento(18, 12, 30, 0));
        assert!(!e.activo);
        assert_eq!(e.proximo.unwrap().id, 1);
        // viernes 12:30 → lunes 10:15 = 3 días menos 2 h 15 min
        assert_eq!(e.minutos_para_proximo, Some(3 * 1440 - 135));
        assert_eq!((e.recreos_hoy, e.recreos_transcurridos_hoy), (2, 2));
    }

    #[test]
    fn el_fin_de_semana_no_hay_recreos_hoy() {
        let e = calcular(&dos_recreos(), momento(19, 10, 20, 0));
        assert_eq!((e.recreos_hoy, e.recreos_transcurridos_hoy), (0, 0));
        assert!(!e.activo);
        assert_eq!(e.minutos_para_proximo, Some(2 * 1440 - 5));
    }

    #[test]
    fn un_recreo_semanal_se_encuentra_siete_dias_despues() {
        // sólo los miércoles; hoy es miércoles 16 y ya pasó
        let recreos = vec![recreo(7, hora(9, 0), hora(9, 20), &[3])];
        let e = calcular(&recreos, momento(16, 11, 0, 0));
        assert_eq!(e.proximo.unwrap().id, 7);
        assert_eq!(e.minutos_para_proximo, Some(7 * 1440 - 120));
        assert_eq!((e.recreos_hoy, e.recreos_transcurridos_hoy), (1, 1));
    }

    #[test]
    fn sin_recreos_todo_vacio() {
        let e = calcular(&[], momento(18, 10, 0, 0));
        assert!(!e.activo);
        assert_eq!(e.recreo_actual, None);
        assert_eq!(e.proximo, None);
        assert_eq!(e.minutos_para_proximo, None);
        assert_eq!(e.minutos_restantes, None);
        assert_eq!((e.recreos_hoy, e.recreos_transcurridos_hoy), (0, 0));
    }

    #[test]
    fn json_igual_al_de_csharp() {
        let e = calcular(&dos_recreos(), momento(18, 10, 20, 30));
        let json = serde_json::to_value(&e).unwrap();
        assert_eq!(
            json,
            serde_json::json!({
                "activo": true,
                "recreoActual": {
                    "id": 1, "nombre": "Recreo 1", "turno": "Manana", "modalidad": "Normal",
                    "horaInicio": "10:15:00", "horaFin": "10:30:00"
                },
                "proximo": {
                    "id": 2, "nombre": "Recreo 2", "turno": "Manana", "modalidad": "Taller",
                    "horaInicio": "12:00:00", "horaFin": "12:10:00"
                },
                "minutosParaProximo": 100,
                "minutosRestantes": 10,
                "recreosHoy": 2,
                "recreosTranscurridosHoy": 1,
                "horaServidor": "2026-12-18T10:20:30"
            })
        );
        // los vacíos van como null, no se omiten
        let json = serde_json::to_value(calcular(&[], momento(18, 10, 0, 0))).unwrap();
        assert_eq!(json["recreoActual"], serde_json::Value::Null);
        assert!(json.as_object().unwrap().contains_key("minutosRestantes"));
    }
}
