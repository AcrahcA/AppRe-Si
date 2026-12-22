//! Ciclo de vida de una entrega de reciclaje (`EntregaService.cs`):
//! En análisis → Pendiente (la IA aprobó) → Canjeado (se validó en el tacho) / Rechazado.

use axum::http::StatusCode;
use chrono::TimeDelta;

use crate::dtos::entregas::{CanjeDto, EntregaDto};
use crate::errors::{ErrorApi, Resultado};
use crate::estado::EstadoApp;
use crate::models::{Entrega, EstadoEntrega, MetodoValidacion, Tacho};
use crate::repositories::entregas::{self, Analisis, NuevaEntrega};
use crate::repositories::{tachos, usuarios};
use crate::services::archivos::{self, ErrorArchivo};
use crate::services::racha::{self, Racha};
use crate::services::vision::Previa;
use crate::services::{codigo_tacho, recreos};
use crate::utils::fecha;
use crate::utils::formulario::ArchivoSubido;

/// Máximo de entregas aprobadas esperando el canje: evita acumular escaneos sin tirar el residuo.
pub const MAX_PENDIENTES: i64 = 5;

const MOTIVO_EXPIRADO: &str = "Expiró el tiempo para validar en el tacho";
const MOTIVO_FUERA_DE_RECREO: &str = "Intento fuera del horario de recreo";
const MOTIVO_IA_POR_DEFECTO: &str = "Residuo no válido o imagen poco clara";

fn alumno_inexistente(id: i32) -> ErrorApi {
    ErrorApi::Interno(format!("el alumno {id} de la sesión no existe"))
}

/// Historial del alumno (regla 9), de la más nueva a la más vieja. Antes vence las pendientes viejas.
pub async fn historial(
    app: &EstadoApp,
    estudiante_id: i32,
    estado: Option<EstadoEntrega>,
) -> Resultado<Vec<EntregaDto>> {
    expirar_pendientes(app, estudiante_id).await?;
    let filas = entregas::historial(&app.pool, estudiante_id, estado).await?;
    Ok(filas.into_iter().map(EntregaDto::from).collect())
}

/// Una entrega del alumno.
pub async fn obtener(app: &EstadoApp, estudiante_id: i32, id: i32) -> Resultado<EntregaDto> {
    entregas::de_estudiante(&app.pool, id, estudiante_id)
        .await?
        .map(EntregaDto::from)
        .ok_or(ErrorApi::RecursoNoEncontrado)
}

/// Marca como rechazadas las entregas pendientes cuyo plazo de canje venció.
pub async fn expirar_pendientes(app: &EstadoApp, estudiante_id: i32) -> Resultado<u64> {
    Ok(entregas::expirar_pendientes(
        &app.pool,
        estudiante_id,
        MOTIVO_EXPIRADO,
        fecha::ahora_utc(),
    )
    .await?)
}

/// Registra la foto, verifica el recreo (regla 2) y la valida con la IA. Fuera del recreo la entrega
/// queda rechazada y se responde 422 con ella, para que la app la muestre.
pub async fn crear(
    app: &EstadoApp,
    estudiante_id: i32,
    foto: ArchivoSubido,
) -> Resultado<(StatusCode, EntregaDto)> {
    let alumno = usuarios::escuela_y_turno(&app.pool, estudiante_id)
        .await?
        .ok_or_else(|| alumno_inexistente(estudiante_id))?;

    expirar_pendientes(app, estudiante_id).await?;
    let pendientes = entregas::contar_pendientes(&app.pool, estudiante_id).await?;
    if pendientes >= MAX_PENDIENTES {
        return Err(ErrorApi::Conflicto(format!(
            "Tenés {pendientes} residuos sin validar. Llevalos al tacho antes de escanear otro."
        )));
    }

    let recreo = recreos::estado(app, alumno.escuela_id, &alumno.turno).await?;
    let mut entrega = entrega_nueva(fecha::ahora_utc());
    let mut nueva = NuevaEntrega {
        estudiante_id,
        escuela_id: alumno.escuela_id,
        recreo_id: recreo.recreo_actual.as_ref().map(|r| r.id),
        fecha_hora: entrega.fecha_hora,
        estado: EstadoEntrega::Rechazado,
        foto_path: None,
        motivo_rechazo: Some(MOTIVO_FUERA_DE_RECREO),
    };

    if !recreo.activo {
        entrega.id = entregas::insertar(&app.pool, &nueva).await?;
        entrega.estado = EstadoEntrega::Rechazado.como_texto().into();
        entrega.motivo_rechazo = Some(MOTIVO_FUERA_DE_RECREO.into());
        return Ok((StatusCode::UNPROCESSABLE_ENTITY, entrega.into()));
    }

    let ruta = match archivos::guardar(&app.config.uploads, &foto.contenido, "entregas").await {
        Ok(ruta) => ruta,
        Err(ErrorArchivo::Invalido(mensaje)) => return Err(ErrorApi::Solicitud(mensaje.into())),
        Err(ErrorArchivo::Disco(e)) => {
            return Err(ErrorApi::Interno(format!(
                "no se pudo guardar la foto: {e}"
            )));
        }
    };
    nueva.estado = EstadoEntrega::EnAnalisis;
    nueva.foto_path = Some(&ruta);
    nueva.motivo_rechazo = None;
    entrega.id = entregas::insertar(&app.pool, &nueva).await?;
    entrega.foto_path = Some(ruta.clone());

    let resultado = app
        .vision
        .analizar(&foto.contenido, &foto.nombre_archivo)
        .await;
    tracing::info!(
        "Entrega {}: IA valido={} material={} confianza={:.2}",
        entrega.id,
        resultado.valido,
        resultado.material.as_deref().unwrap_or(""),
        resultado.confianza
    );

    let (estado, expira_en, motivo) = if resultado.valido {
        let plazo = TimeDelta::try_minutes(app.config.canje_expiracion_minutos)
            .and_then(|m| fecha::ahora_utc().checked_add_signed(m))
            .ok_or_else(|| ErrorApi::Interno("CANJE_EXPIRACION_MINUTOS fuera de rango".into()))?;
        (EstadoEntrega::Pendiente, Some(plazo), None)
    } else {
        let motivo = resultado
            .motivo
            .clone()
            .unwrap_or_else(|| MOTIVO_IA_POR_DEFECTO.into());
        (EstadoEntrega::Rechazado, None, Some(motivo))
    };
    let analisis = Analisis {
        estado,
        material: resultado.material.as_deref(),
        confianza: resultado.confianza,
        motivo_rechazo: motivo.as_deref(),
        expira_en,
    };
    entregas::guardar_analisis(&app.pool, entrega.id, &analisis).await?;

    entrega.estado = estado.como_texto().into();
    entrega.material_detectado = resultado.material;
    entrega.confianza_ia = Some(resultado.confianza);
    entrega.motivo_rechazo = motivo;
    entrega.expira_en = expira_en;
    Ok((StatusCode::OK, entrega.into()))
}

/// Mira un cuadro de la cámara y avisa si el residuo se ve bien (recuadro, más cerca, más lejos, más luz…).
/// No guarda la foto ni crea ninguna entrega. Fuera del recreo no consulta a la IA: no tendría para qué.
pub async fn previsualizar(
    app: &EstadoApp,
    estudiante_id: i32,
    foto: ArchivoSubido,
) -> Resultado<Previa> {
    if archivos::detectar_extension(&foto.contenido).is_none() {
        return Err(ErrorApi::Solicitud(
            "El archivo no es una imagen válida (JPG, PNG o WebP)".into(),
        ));
    }
    let alumno = usuarios::escuela_y_turno(&app.pool, estudiante_id)
        .await?
        .ok_or_else(|| alumno_inexistente(estudiante_id))?;
    let recreo = recreos::estado(app, alumno.escuela_id, &alumno.turno).await?;
    if !recreo.activo {
        return Ok(Previa::sin_servicio("La cámara se habilita en el recreo"));
    }
    Ok(app
        .vision
        .previsualizar(&foto.contenido, &foto.nombre_archivo)
        .await)
}

/// Una entrega recién creada, en análisis, todavía sin guardar.
fn entrega_nueva(fecha_hora: chrono::DateTime<chrono::Utc>) -> Entrega {
    Entrega {
        id: 0,
        fecha_hora,
        foto_path: None,
        estado: EstadoEntrega::EnAnalisis.como_texto().into(),
        material_detectado: None,
        confianza_ia: None,
        motivo_rechazo: None,
        metodo_validacion: None,
        fecha_canje: None,
        expira_en: None,
        xp_otorgada: 0,
        tacho_ubicacion: None,
    }
}

/// Canje presencial: valida el tacho (NFC o QR) de la misma escuela y libera la experiencia (regla 4).
/// Todo pasa en una transacción con el alumno y la entrega bloqueados.
pub async fn canjear(
    app: &EstadoApp,
    estudiante_id: i32,
    id: i32,
    metodo: MetodoValidacion,
    codigo: &str,
) -> Resultado<CanjeDto> {
    let mut tx = app.pool.begin().await?;
    let mut alumno = usuarios::progreso_para_actualizar(&mut tx, estudiante_id)
        .await?
        .ok_or_else(|| alumno_inexistente(estudiante_id))?;
    let mut entrega = entregas::de_estudiante_para_canje(&mut tx, id, estudiante_id)
        .await?
        .ok_or_else(|| ErrorApi::NoEncontrado("Entrega no encontrada".into()))?;
    if entrega.estado != EstadoEntrega::Pendiente.como_texto() {
        return Err(ErrorApi::Solicitud(
            "Esta entrega no está pendiente de canje".into(),
        ));
    }

    if entrega
        .expira_en
        .is_some_and(|expira| expira < fecha::ahora_utc())
    {
        entregas::rechazar(&mut tx, id, MOTIVO_EXPIRADO).await?;
        tx.commit().await?;
        return Err(ErrorApi::Solicitud(MOTIVO_EXPIRADO.into()));
    }

    let activos = tachos::activos_de(&mut tx, alumno.escuela_id).await?;
    let Some(tacho) = buscar_tacho(&activos, metodo, codigo) else {
        tracing::warn!(
            "Canje rechazado: código {} no coincide con ningún tacho activo de la escuela {}",
            metodo.como_texto(),
            alumno.escuela_id
        );
        return Err(ErrorApi::Solicitud(
            match metodo {
                MetodoValidacion::Nfc => {
                    "Ese sticker NFC no corresponde a un tacho activo de tu escuela"
                }
                MetodoValidacion::Qr => {
                    "Ese código QR no corresponde a un tacho activo de tu escuela"
                }
            }
            .into(),
        ));
    };

    let xp = app.config.xp_por_canje;
    let fecha_canje = fecha::ahora_utc();
    entregas::canjear(&mut tx, id, tacho.id, metodo.como_texto(), fecha_canje, xp).await?;

    // Mismas cuentas que C# (que no controla el desborde de un int).
    alumno.xp_banco = alumno.xp_banco.wrapping_add(xp);
    alumno.total_reciclajes = alumno.total_reciclajes.wrapping_add(1);
    let mut r = Racha {
        actual: alumno.racha_actual,
        maxima: alumno.racha_maxima,
        vidas: alumno.vidas_racha,
        ultimo_dia: alumno.ultimo_dia_racha,
    };
    racha::registrar_actividad(&mut r, fecha::hoy_local(app.config.zona));
    alumno.racha_actual = r.actual;
    alumno.racha_maxima = r.maxima;
    alumno.vidas_racha = r.vidas;
    alumno.ultimo_dia_racha = r.ultimo_dia;
    usuarios::guardar_progreso(&mut tx, estudiante_id, &alumno).await?;
    tx.commit().await?;

    entrega.estado = EstadoEntrega::Canjeado.como_texto().into();
    entrega.tacho_ubicacion = Some(tacho.ubicacion.clone());
    entrega.metodo_validacion = Some(metodo.como_texto().into());
    entrega.fecha_canje = Some(fecha_canje);
    entrega.xp_otorgada = xp;
    Ok(CanjeDto {
        entrega: entrega.into(),
        xp_banco: alumno.xp_banco,
        racha_actual: alumno.racha_actual,
        total_reciclajes: alumno.total_reciclajes,
    })
}

/// Busca el tacho comparando códigos normalizados, así un ID de chip "04:a2:3b" coincide con "04A23B"
/// cargado en el panel. Si no aparece, prueba con el otro código del tacho: algunos alumnos graban el
/// código del QR en el sticker NFC (o al revés).
pub fn buscar_tacho<'a>(
    tachos: &'a [Tacho],
    metodo: MetodoValidacion,
    codigo: &str,
) -> Option<&'a Tacho> {
    let buscado = codigo_tacho::normalizar(codigo);
    if buscado.is_empty() {
        return None;
    }
    // (código del método usado, el otro código del tacho)
    let codigos = |t: &'a Tacho| match metodo {
        MetodoValidacion::Nfc => (t.nfc_token.as_str(), t.qr_codigo.as_str()),
        MetodoValidacion::Qr => (t.qr_codigo.as_str(), t.nfc_token.as_str()),
    };
    let coincide = |codigo: &str| codigo_tacho::normalizar(codigo) == buscado;
    tachos
        .iter()
        .find(|t| coincide(codigos(t).0))
        .or_else(|| tachos.iter().find(|t| coincide(codigos(t).1)))
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn tacho(id: i32, nfc: &str, qr: &str) -> Tacho {
        Tacho {
            id,
            ubicacion: format!("Tacho {id}"),
            nfc_token: nfc.into(),
            qr_codigo: qr.into(),
        }
    }

    #[test]
    fn busca_el_tacho_por_su_codigo_normalizado() {
        let tachos = [
            tacho(1, "04A23B", "RESI-PATIO"),
            tacho(2, "04:FF:10", "RESI-BUFFET"),
        ];
        let id = |m, c| buscar_tacho(&tachos, m, c).map(|t| t.id);
        assert_eq!(id(MetodoValidacion::Nfc, "04:a2:3b"), Some(1));
        assert_eq!(id(MetodoValidacion::Qr, "resi buffet"), Some(2));
        // el código del QR grabado en el sticker NFC
        assert_eq!(id(MetodoValidacion::Nfc, "RESI-PATIO"), Some(1));
        assert_eq!(id(MetodoValidacion::Qr, "04ff10"), Some(2));
        assert_eq!(id(MetodoValidacion::Nfc, "otro"), None);
        assert_eq!(id(MetodoValidacion::Nfc, " :- "), None);
    }

    #[test]
    fn primero_busca_por_el_metodo_usado() {
        // El NFC de un tacho es igual al QR de otro: con NFC gana el NFC.
        let tachos = [tacho(1, "AAA", "BBB"), tacho(2, "BBB", "CCC")];
        assert_eq!(
            buscar_tacho(&tachos, MetodoValidacion::Nfc, "bbb").map(|t| t.id),
            Some(2)
        );
        assert_eq!(
            buscar_tacho(&tachos, MetodoValidacion::Qr, "bbb").map(|t| t.id),
            Some(1)
        );
    }
}
