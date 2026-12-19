//! Datos del alumno con sesión (`EstudiantesController.cs`): perfil, pantalla de inicio, token de
//! notificaciones y tema preferido.

use chrono::{DateTime, Datelike, Days, NaiveDate, NaiveDateTime, NaiveTime, TimeZone, Utc};
use chrono_tz::Tz;

use crate::dtos::avatares::AvatarColeccionDto;
use crate::dtos::estudiante::{DashboardDto, EstudianteDto, ProgresoHoyDto};
use crate::errors::{ErrorApi, Resultado};
use crate::estado::EstadoApp;
use crate::models::Estudiante;
use crate::repositories::{avatares, entregas, usuarios};
use crate::services::recreos;
use crate::utils::fecha;

/// El alumno de la sesión. Si el token es válido pero el alumno ya no existe, la API de C# falla con
/// un error 500 (no lo encuentra); acá también es un error interno.
pub(crate) async fn yo(app: &EstadoApp, id: i32) -> Resultado<Estudiante> {
    usuarios::estudiante_por_id(&app.pool, id)
        .await?
        .ok_or_else(|| alumno_inexistente(id))
}

pub(crate) fn alumno_inexistente(id: i32) -> ErrorApi {
    ErrorApi::Interno(format!("el alumno {id} de la sesión no existe"))
}

/// `GET /api/me`.
pub async fn perfil(app: &EstadoApp, id: i32) -> Resultado<EstudianteDto> {
    let e = yo(app, id).await?;
    Ok(EstudianteDto::desde(&e, fecha::hoy_local(app.config.zona)))
}

/// `GET /api/me/dashboard`: alumno, avatar activo, progreso de hoy, canjes de la semana, entregas
/// pendientes de canje y estado del recreo.
pub async fn dashboard(app: &EstadoApp, id: i32) -> Resultado<DashboardDto> {
    let e = yo(app, id).await?;
    let zona = app.config.zona;
    let ahora = fecha::ahora_local(zona);
    let hoy = ahora.date();

    // Las consultas no dependen entre sí: van en paralelo (con una base remota, cada ida y vuelta pesa).
    let activo = async {
        Ok::<_, ErrorApi>(match e.avatar_activo_id {
            Some(coleccion) => avatares::de_coleccion(&app.pool, coleccion).await?,
            None => None,
        })
    };
    let canjes = async {
        let desde = inicio_de_semana_utc(ahora, zona);
        Ok::<_, ErrorApi>(entregas::fechas_de_canje_desde(&app.pool, e.id, desde).await?)
    };
    let pendientes = async {
        Ok::<_, ErrorApi>(entregas::pendientes_vigentes(&app.pool, e.id, Utc::now()).await?)
    };
    let recreo = recreos::estado(app, e.escuela_id, &e.turno);
    let (activo, canjes, pendientes, recreo) =
        tokio::try_join!(activo, canjes, pendientes, recreo)?;

    let (semana_actual, residuos_hoy) = resumen_de_canjes(&canjes, zona, hoy);
    Ok(DashboardDto {
        estudiante: EstudianteDto::desde(&e, hoy),
        avatar_activo: activo.map(|a| AvatarColeccionDto::desde(&a, &e)),
        hoy: ProgresoHoyDto {
            recreos_transcurridos: recreo.recreos_transcurridos_hoy,
            recreos_hoy: recreo.recreos_hoy,
            residuos_hoy,
            meta_diaria: app.config.meta_diaria_residuos,
        },
        semana_actual,
        pendientes_de_canje: pendientes as i32,
        recreo,
    })
}

/// `PUT /api/me/push-token`.
pub async fn guardar_push_token(app: &EstadoApp, id: i32, token: &str) -> Resultado<()> {
    match usuarios::guardar_push_token(&app.pool, id, token).await? {
        0 => Err(alumno_inexistente(id)),
        _ => Ok(()),
    }
}

/// `PUT /api/me/tema` (el tema ya viene validado: claro, oscuro o sistema).
pub async fn guardar_tema(app: &EstadoApp, id: i32, tema: &str) -> Resultado<()> {
    match usuarios::guardar_tema(&app.pool, id, tema).await? {
        0 => Err(alumno_inexistente(id)),
        _ => Ok(()),
    }
}

/// Lunes de la semana de `ahora` a las 00:00 en la zona de la escuela, en UTC.
pub fn inicio_de_semana_utc(ahora: NaiveDateTime, zona: Tz) -> DateTime<Utc> {
    let lunes = ahora.date() - Days::new(u64::from(ahora.weekday().num_days_from_monday()));
    let medianoche = lunes.and_time(NaiveTime::MIN);
    // `latest`: si la hora se repite por un cambio de horario, .NET toma la hora estándar (la segunda).
    // Si no existe (salto de horario a la medianoche), se toma la primera hora válida después.
    zona.from_local_datetime(&medianoche)
        .latest()
        .or_else(|| {
            zona.from_local_datetime(&(medianoche + chrono::Duration::hours(1)))
                .earliest()
        })
        .map_or_else(
            || Utc.from_utc_datetime(&medianoche),
            |f| f.with_timezone(&Utc),
        )
}

/// Con las fechas de canje de la semana: qué días hábiles (lunes a viernes) hubo canjes y cuántos
/// residuos se canjearon hoy (hoy cuenta aunque sea fin de semana).
pub fn resumen_de_canjes(canjes: &[DateTime<Utc>], zona: Tz, hoy: NaiveDate) -> ([bool; 5], i32) {
    let mut semana = [false; 5];
    let mut residuos_hoy = 0;
    for canje in canjes {
        let local = canje.with_timezone(&zona).naive_local();
        if let Some(dia) = semana.get_mut(local.weekday().num_days_from_monday() as usize) {
            *dia = true;
        }
        if local.date() == hoy {
            residuos_hoy += 1;
        }
    }
    (semana, residuos_hoy)
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use chrono_tz::America::Argentina::Buenos_Aires;

    /// Diciembre de 2026: el 14 es lunes. Buenos Aires es UTC-3 todo el año.
    fn local(dia: u32, h: u32, m: u32) -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, 12, dia)
            .unwrap()
            .and_hms_opt(h, m, 0)
            .unwrap()
    }

    fn utc(dia: u32, h: u32, m: u32) -> DateTime<Utc> {
        Utc.from_utc_datetime(&local(dia, h, m))
    }

    #[test]
    fn la_semana_empieza_el_lunes_a_la_medianoche_local() {
        // viernes 18 a las 22:00 → lunes 14 00:00 de Buenos Aires = 03:00 UTC
        assert_eq!(
            inicio_de_semana_utc(local(18, 22, 0), Buenos_Aires),
            utc(14, 3, 0)
        );
        // el lunes a primera hora es el mismo lunes; el domingo pertenece a la semana anterior
        assert_eq!(
            inicio_de_semana_utc(local(14, 0, 5), Buenos_Aires),
            utc(14, 3, 0)
        );
        assert_eq!(
            inicio_de_semana_utc(local(20, 23, 0), Buenos_Aires),
            utc(14, 3, 0)
        );
        assert_eq!(
            inicio_de_semana_utc(local(18, 1, 0), Tz::UTC),
            utc(14, 0, 0)
        );
    }

    #[test]
    fn canjes_por_dia_habil_y_residuos_de_hoy() {
        let canjes = [
            utc(14, 13, 0), // lunes
            utc(16, 2, 0),  // miércoles 02:00 UTC = martes 23:00 en Buenos Aires
            utc(18, 15, 0), // viernes (hoy)
            utc(18, 16, 0), // viernes (hoy)
            utc(19, 2, 30), // sábado 02:30 UTC = viernes 23:30 local (hoy)
        ];
        let hoy = NaiveDate::from_ymd_opt(2026, 12, 18).unwrap();
        let (semana, hoy_n) = resumen_de_canjes(&canjes, Buenos_Aires, hoy);
        assert_eq!(semana, [true, true, false, false, true]);
        assert_eq!(hoy_n, 3);
    }

    #[test]
    fn el_fin_de_semana_no_marca_dias_pero_cuenta_para_hoy() {
        let sabado = NaiveDate::from_ymd_opt(2026, 12, 19).unwrap();
        let (semana, hoy_n) = resumen_de_canjes(&[utc(19, 15, 0)], Buenos_Aires, sabado);
        assert_eq!(semana, [false; 5]);
        assert_eq!(hoy_n, 1);
    }
}
