//! Panel de administración (`AdminController.cs`): estadísticas, escuelas con sus cursos, recreos y
//! tachos, alumnos, auditoría de entregas, catálogo de avatares, moderación de grupos y hora del
//! servidor. Sólo para administradores (lo controla la ruta).
//!
//! Los errores son los de C#: `NotFound()` (404 con "problem details"), `BadRequest`/`Conflict` con
//! `{ "mensaje": ... }`. Los listados que C# ordena en memoria (el detalle de una escuela) se ordenan acá
//! igual: textos con la comparación de .NET y orden estable.

use chrono::NaiveTime;
use chrono_tz::Tz;

use crate::dtos::admin::{
    CodigosTachoDto, EscuelaDetalleDto, EstadisticasDto, HoraServidorDto, IdDto, PaginaEntregasDto,
    SolicitudAvatar, SolicitudCurso, SolicitudEscuela, SolicitudPassword, SolicitudRecreo,
    SolicitudTacho, TachoCreadoDto,
};
use crate::errors::{ErrorApi, Resultado};
use crate::estado::EstadoApp;
use crate::models::panel::{EscuelaResumen, EstudianteDelPanel, GrupoDelPanel, TachoDelPanel};
use crate::models::{Avatar, EstadoEntrega};
use crate::repositories::avatares::{self, DatosAvatar};
use crate::repositories::entregas::{self, FiltroAuditoria};
use crate::repositories::recreos::{self, DatosRecreo};
use crate::repositories::tachos::{self, DatosTacho};
use crate::repositories::{escuelas, estadisticas, grupos, usuarios};
use crate::services::contrasena;
use crate::utils::{fecha, texto};

/// Cantidad de etapas de un avatar (`Progresion.Etapas`).
const ETAPAS: usize = 4;
/// Entregas por página en la auditoría.
const POR_PAGINA: i32 = 50;

const SIN_HORARIO: &str = "La hora de fin debe ser posterior al inicio";
const CODIGO_REPETIDO: &str = "El token NFC o el código QR ya existen";
const SIN_ETAPAS: &str = "Debe indicar el nombre de las 4 etapas";

/// `NotFound()` si `filas` es 0 (no existía lo que se quería cambiar o borrar).
fn encontrado(filas: u64) -> Resultado<()> {
    if filas == 0 {
        Err(ErrorApi::RecursoNoEncontrado)
    } else {
        Ok(())
    }
}

/// Texto obligatorio ya validado (`[Required]`), sin espacios alrededor.
fn recortado(texto: &Option<String>) -> &str {
    texto.as_deref().unwrap_or_default().trim()
}

// ---------- estadísticas ----------

pub async fn estadisticas(app: &EstadoApp) -> Resultado<EstadisticasDto> {
    let entregas_por_estado = estadisticas::entregas_por_estado(&app.pool).await?;
    let reciclajes_por_material = estadisticas::reciclajes_por_material(&app.pool).await?;
    let ranking_escuelas = estadisticas::ranking_de_escuelas(&app.pool).await?;
    let t = estadisticas::totales(&app.pool).await?;
    Ok(EstadisticasDto {
        escuelas: t.escuelas,
        estudiantes: t.estudiantes,
        tachos: t.tachos,
        grupos: t.grupos,
        entregas_por_estado,
        reciclajes_por_material,
        ranking_escuelas,
    })
}

// ---------- escuelas y cursos ----------

pub async fn escuelas(app: &EstadoApp) -> Resultado<Vec<EscuelaResumen>> {
    Ok(escuelas::resumen(&app.pool).await?)
}

/// Posición del turno para ordenar como el enum de C# (Manana = 0, Tarde = 1; si en la base quedó un
/// número, ese número).
fn orden_de_turno(turno: &str) -> i64 {
    match turno {
        "Manana" => 0,
        "Tarde" => 1,
        otro => otro.trim().parse().unwrap_or(i64::MAX),
    }
}

pub async fn escuela(app: &EstadoApp, id: i32) -> Resultado<EscuelaDetalleDto> {
    let e = escuelas::por_id(&app.pool, id)
        .await?
        .ok_or(ErrorApi::RecursoNoEncontrado)?;
    let mut cursos = escuelas::cursos_de_escuela(&app.pool, id).await?;
    let mut recreos = recreos::de_escuela(&app.pool, id).await?;
    let mut tachos = tachos::de_escuela(&app.pool, id).await?;
    cursos.sort_by(|a, b| texto::comparar(&a.nombre, &b.nombre));
    recreos.sort_by(|a, b| {
        orden_de_turno(&a.turno)
            .cmp(&orden_de_turno(&b.turno))
            .then(a.hora_inicio.cmp(&b.hora_inicio))
    });
    tachos.sort_by(|a, b| texto::comparar(&a.ubicacion, &b.ubicacion));
    Ok(EscuelaDetalleDto {
        id: e.id,
        nombre: e.nombre,
        direccion: e.direccion,
        activa: e.activa,
        cursos,
        recreos,
        tachos,
    })
}

pub async fn crear_escuela(app: &EstadoApp, s: SolicitudEscuela) -> Resultado<IdDto> {
    let id = escuelas::crear(
        &app.pool,
        recortado(&s.nombre),
        recortado(&s.direccion),
        s.activa,
        fecha::ahora_utc(),
    )
    .await?;
    Ok(IdDto { id })
}

pub async fn editar_escuela(app: &EstadoApp, id: i32, s: SolicitudEscuela) -> Resultado<()> {
    let filas = escuelas::editar(
        &app.pool,
        id,
        recortado(&s.nombre),
        recortado(&s.direccion),
        s.activa,
    )
    .await?;
    encontrado(filas)
}

/// Una escuela con alumnos no se borra (se desactiva). Sus cursos, recreos y tachos se borran con ella.
pub async fn borrar_escuela(app: &EstadoApp, id: i32) -> Resultado<()> {
    if escuelas::tiene_estudiantes(&app.pool, id).await? {
        return Err(ErrorApi::Solicitud(
            "La escuela tiene estudiantes; desactivala en lugar de borrarla".into(),
        ));
    }
    encontrado(escuelas::borrar(&app.pool, id).await?)
}

pub async fn crear_curso(app: &EstadoApp, escuela_id: i32, s: SolicitudCurso) -> Resultado<IdDto> {
    if !escuelas::existe(&app.pool, escuela_id).await? {
        return Err(ErrorApi::RecursoNoEncontrado);
    }
    let nombre = recortado(&s.nombre);
    if escuelas::curso_existe(&app.pool, escuela_id, nombre).await? {
        return Err(ErrorApi::Conflicto("El curso ya existe".into()));
    }
    let id = escuelas::crear_curso(&app.pool, escuela_id, nombre).await?;
    Ok(IdDto { id })
}

pub async fn borrar_curso(app: &EstadoApp, id: i32) -> Resultado<()> {
    if escuelas::curso_tiene_estudiantes(&app.pool, id).await? {
        return Err(ErrorApi::Solicitud(
            "Hay estudiantes asignados a este curso".into(),
        ));
    }
    encontrado(escuelas::borrar_curso(&app.pool, id).await?)
}

// ---------- recreos ----------

/// Días del recreo como `Aplicar` en C#: sin repetidos (queda el primero) y sólo de 0 a 6; si no vino o
/// vino vacío, de lunes a viernes.
fn dias_de_recreo(dias: Option<&[i32]>) -> Vec<i32> {
    match dias {
        Some(dias) if !dias.is_empty() => {
            let mut vistos = Vec::new();
            for &d in dias {
                if (0..=6).contains(&d) && !vistos.contains(&d) {
                    vistos.push(d);
                }
            }
            vistos
        }
        _ => vec![1, 2, 3, 4, 5],
    }
}

fn controlar_horario(inicio: NaiveTime, fin: NaiveTime) -> Resultado<()> {
    if fin <= inicio {
        Err(ErrorApi::Solicitud(SIN_HORARIO.into()))
    } else {
        Ok(())
    }
}

fn datos_de_recreo<'a>(s: &'a SolicitudRecreo, dias: &'a [i32]) -> DatosRecreo<'a> {
    DatosRecreo {
        nombre: recortado(&s.nombre),
        turno: s.turno.como_texto(),
        modalidad: s.modalidad.como_texto(),
        hora_inicio: s.hora_inicio,
        hora_fin: s.hora_fin,
        dias_semana: dias,
        activo: s.activo,
    }
}

pub async fn crear_recreo(
    app: &EstadoApp,
    escuela_id: i32,
    s: SolicitudRecreo,
) -> Resultado<IdDto> {
    if !escuelas::existe(&app.pool, escuela_id).await? {
        return Err(ErrorApi::RecursoNoEncontrado);
    }
    controlar_horario(s.hora_inicio, s.hora_fin)?;
    let dias = dias_de_recreo(s.dias_semana.as_deref());
    let id = recreos::crear(&app.pool, escuela_id, &datos_de_recreo(&s, &dias)).await?;
    Ok(IdDto { id })
}

pub async fn editar_recreo(app: &EstadoApp, id: i32, s: SolicitudRecreo) -> Resultado<()> {
    if !recreos::existe(&app.pool, id).await? {
        return Err(ErrorApi::RecursoNoEncontrado);
    }
    controlar_horario(s.hora_inicio, s.hora_fin)?;
    let dias = dias_de_recreo(s.dias_semana.as_deref());
    encontrado(recreos::editar(&app.pool, id, &datos_de_recreo(&s, &dias)).await?)
}

pub async fn borrar_recreo(app: &EstadoApp, id: i32) -> Resultado<()> {
    encontrado(recreos::borrar(&app.pool, id).await?)
}

// ---------- tachos ----------

/// Código nuevo para un tacho, como `Codigo(prefijo)` en C#: el prefijo, un guion y 12 bytes al azar en
/// hexadecimal (mayúsculas). El generador de `rand` es criptográficamente seguro.
fn codigo(prefijo: &str) -> String {
    let bytes: [u8; 12] = rand::random();
    let hexadecimal: String = bytes.iter().map(|b| format!("{b:02X}")).collect();
    format!("{prefijo}-{hexadecimal}")
}

fn codigo_nfc() -> String {
    codigo("NFC")
}

fn codigo_qr() -> String {
    codigo("RESI-TACHO")
}

/// El texto sin espacios alrededor, o `None` si vino vacío o sólo con espacios.
fn con_contenido(texto: &Option<String>) -> Option<&str> {
    texto.as_deref().map(str::trim).filter(|t| !t.is_empty())
}

/// Un error de la base al guardar un tacho (código repetido, o una escuela que no existe al editar) es
/// un 409, como el `catch (DbUpdateException)` de C#.
fn conflicto_de_codigos(e: sqlx::Error) -> ErrorApi {
    match e {
        sqlx::Error::Database(_) => ErrorApi::Conflicto(CODIGO_REPETIDO.into()),
        otro => ErrorApi::BaseDeDatos(otro),
    }
}

pub async fn tachos(app: &EstadoApp, escuela_id: Option<i32>) -> Resultado<Vec<TachoDelPanel>> {
    Ok(tachos::del_panel(&app.pool, escuela_id).await?)
}

pub async fn crear_tacho(app: &EstadoApp, s: SolicitudTacho) -> Resultado<TachoCreadoDto> {
    if !escuelas::existe(&app.pool, s.escuela_id).await? {
        return Err(ErrorApi::Solicitud("Escuela inválida".into()));
    }
    let nfc_token = con_contenido(&s.nfc_token).map_or_else(codigo_nfc, str::to_string);
    let qr_codigo = con_contenido(&s.qr_codigo).map_or_else(codigo_qr, str::to_string);
    let datos = DatosTacho {
        escuela_id: s.escuela_id,
        ubicacion: recortado(&s.ubicacion),
        nfc_token: &nfc_token,
        qr_codigo: &qr_codigo,
        activo: s.activo,
    };
    let id = tachos::crear(&app.pool, &datos)
        .await
        .map_err(conflicto_de_codigos)?;
    Ok(TachoCreadoDto {
        id,
        nfc_token,
        qr_codigo,
    })
}

/// Un token NFC o código QR vacío deja el que tenía. La escuela no se controla: si no existe, la base
/// lo rechaza y responde 409, como en C#.
pub async fn editar_tacho(app: &EstadoApp, id: i32, s: SolicitudTacho) -> Resultado<()> {
    if !tachos::existe(&app.pool, id).await? {
        return Err(ErrorApi::RecursoNoEncontrado);
    }
    let filas = tachos::editar(
        &app.pool,
        id,
        s.escuela_id,
        recortado(&s.ubicacion),
        s.activo,
        con_contenido(&s.nfc_token),
        con_contenido(&s.qr_codigo),
    )
    .await
    .map_err(conflicto_de_codigos)?;
    encontrado(filas)
}

pub async fn regenerar_tacho(app: &EstadoApp, id: i32) -> Resultado<CodigosTachoDto> {
    let (nfc_token, qr_codigo) = (codigo_nfc(), codigo_qr());
    encontrado(tachos::cambiar_codigos(&app.pool, id, &nfc_token, &qr_codigo).await?)?;
    Ok(CodigosTachoDto {
        nfc_token,
        qr_codigo,
    })
}

/// Un tacho donde ya se canjearon entregas no se borra: se da de baja.
pub async fn borrar_tacho(app: &EstadoApp, id: i32) -> Resultado<()> {
    if !tachos::existe(&app.pool, id).await? {
        return Err(ErrorApi::RecursoNoEncontrado);
    }
    let filas = if tachos::tiene_entregas(&app.pool, id).await? {
        tachos::dar_de_baja(&app.pool, id).await?
    } else {
        tachos::borrar(&app.pool, id).await?
    };
    encontrado(filas)
}

// ---------- alumnos ----------

/// Hasta 500 alumnos por nombre; `buscar` busca en el nombre completo y en el usuario, sin distinguir
/// mayúsculas (con `%` y `_` como comodines, igual que en C#).
pub async fn estudiantes(
    app: &EstadoApp,
    escuela_id: Option<i32>,
    buscar: Option<&str>,
) -> Resultado<Vec<EstudianteDelPanel>> {
    let patron = buscar
        .map(str::trim)
        .filter(|b| !b.is_empty())
        .map(|b| format!("%{b}%"));
    Ok(usuarios::del_panel(&app.pool, escuela_id, patron.as_deref()).await?)
}

pub async fn activar_estudiante(app: &EstadoApp, id: i32, valor: bool) -> Resultado<()> {
    encontrado(usuarios::fijar_activo(&app.pool, id, valor).await?)
}

pub async fn cambiar_password(app: &EstadoApp, id: i32, s: SolicitudPassword) -> Resultado<()> {
    if !usuarios::estudiante_existe(&app.pool, id).await? {
        return Err(ErrorApi::RecursoNoEncontrado);
    }
    let hash = contrasena::hashear(s.nueva_password.unwrap_or_default()).await?;
    encontrado(usuarios::cambiar_password(&app.pool, id, &hash).await?)
}

// ---------- auditoría de entregas ----------

/// Una página (50) de entregas, de la más nueva a la más vieja. Una página menor que 1 muestra la
/// primera, pero la respuesta dice la que se pidió (como en C#).
pub async fn entregas(
    app: &EstadoApp,
    escuela_id: Option<i32>,
    estado: Option<EstadoEntrega>,
    pagina: i32,
) -> Resultado<PaginaEntregasDto> {
    let filtro = FiltroAuditoria {
        escuela_id,
        estado: estado.map(EstadoEntrega::como_texto),
    };
    let total = entregas::contar_auditoria(&app.pool, &filtro).await?;
    // Como en C# (aritmética sin control de desborde): una página enorme da una posición negativa y la
    // base responde con un error.
    let desde = (pagina.max(1) - 1).wrapping_mul(POR_PAGINA);
    let items = entregas::pagina_de_auditoria(&app.pool, &filtro, desde).await?;
    Ok(PaginaEntregasDto {
        total,
        pagina,
        items,
    })
}

// ---------- avatares ----------

pub async fn avatares(app: &EstadoApp) -> Resultado<Vec<Avatar>> {
    Ok(avatares::todos(&app.pool).await?)
}

fn controlar_etapas(s: &SolicitudAvatar) -> Resultado<()> {
    if s.nombres_etapas.as_ref().map(Vec::len) == Some(ETAPAS) {
        Ok(())
    } else {
        Err(ErrorApi::Solicitud(SIN_ETAPAS.into()))
    }
}

/// Los datos como `AplicarAvatar` en C#: textos sin espacios alrededor, la clave en minúsculas y el
/// costo nunca negativo. Los nombres de las etapas van tal cual.
fn datos_de_avatar<'a>(s: &'a SolicitudAvatar, clave: &'a str) -> DatosAvatar<'a> {
    DatosAvatar {
        nombre: recortado(&s.nombre),
        clase: recortado(&s.clase),
        clave,
        descripcion: recortado(&s.descripcion),
        nombres_etapas: s.nombres_etapas.as_deref().unwrap_or_default(),
        costo_desbloqueo: s.costo_desbloqueo.max(0),
        activo: s.activo,
    }
}

pub async fn crear_avatar(app: &EstadoApp, s: SolicitudAvatar) -> Resultado<IdDto> {
    controlar_etapas(&s)?;
    let clave = texto::minusculas_invariante(recortado(&s.clave));
    let id = avatares::crear(&app.pool, &datos_de_avatar(&s, &clave)).await?;
    Ok(IdDto { id })
}

pub async fn editar_avatar(app: &EstadoApp, id: i32, s: SolicitudAvatar) -> Resultado<()> {
    if !avatares::existe(&app.pool, id).await? {
        return Err(ErrorApi::RecursoNoEncontrado);
    }
    controlar_etapas(&s)?;
    let clave = texto::minusculas_invariante(recortado(&s.clave));
    encontrado(avatares::editar(&app.pool, id, &datos_de_avatar(&s, &clave)).await?)
}

// ---------- grupos ----------

pub async fn grupos(app: &EstadoApp) -> Resultado<Vec<GrupoDelPanel>> {
    Ok(grupos::del_panel(&app.pool).await?)
}

/// Borra el grupo con sus mensajes e integrantes.
pub async fn borrar_grupo(app: &EstadoApp, id: i32) -> Resultado<()> {
    let mut tx = app.pool.begin().await?;
    let filas = grupos::borrar(&mut tx, id).await?;
    encontrado(filas)?; // si no existía, la transacción se deshace (no borra mensajes sueltos)
    tx.commit().await?;
    Ok(())
}

// ---------- hora del servidor ----------

/// La hora UTC, la local de las escuelas y el nombre de la zona. Si la zona es UTC, la hora local sale
/// con "Z" (en .NET, convertir a UTC da una fecha UTC).
pub fn hora_servidor(app: &EstadoApp) -> HoraServidorDto {
    let utc = fecha::ahora_utc();
    let zona: Tz = app.config.zona;
    let local = if zona == Tz::UTC {
        fecha::texto(&utc)
    } else {
        fecha::texto_local(&utc.with_timezone(&zona).naive_local())
    };
    HoraServidorDto {
        utc: fecha::texto(&utc),
        local,
        zona: zona.name().to_string(),
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn dias_como_aplicar_de_csharp() {
        assert_eq!(dias_de_recreo(None), [1, 2, 3, 4, 5]);
        assert_eq!(dias_de_recreo(Some(&[])), [1, 2, 3, 4, 5]);
        assert_eq!(dias_de_recreo(Some(&[3, 3, 9, 1, -1, 3, 0])), [3, 1, 0]);
        assert!(dias_de_recreo(Some(&[7, 8])).is_empty());
    }

    #[test]
    fn codigos_de_tacho() {
        let c = codigo_qr();
        assert!(c.starts_with("RESI-TACHO-"));
        let hex = &c["RESI-TACHO-".len()..];
        assert_eq!(hex.len(), 24);
        assert!(
            hex.bytes()
                .all(|b| b.is_ascii_digit() || b.is_ascii_uppercase())
        );
        assert_ne!(codigo_nfc(), codigo_nfc());
    }

    #[test]
    fn turnos_en_el_orden_del_enum() {
        let mut t = ["Tarde", "Manana", "5", "Tarde"];
        t.sort_by_key(|x| orden_de_turno(x));
        assert_eq!(t, ["Manana", "Tarde", "Tarde", "5"]);
    }
}
