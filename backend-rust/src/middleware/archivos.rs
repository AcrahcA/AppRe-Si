//! Archivos estáticos como los sirve `UseStaticFiles` de ASP.NET (`StaticFileMiddleware`):
//! - sólo `GET` y `HEAD`, sólo extensiones con tipo conocido (ver `utils::tipos_mime`);
//! - nada de carpetas, archivos ocultos (que empiezan con punto) ni rutas que salgan de la carpeta;
//! - `ETag` y `Last-Modified` calculados igual que ASP.NET (los mismos archivos dan los mismos valores),
//!   con sus condiciones (`If-Match`, `If-None-Match`, `If-Modified-Since`, `If-Unmodified-Since`: 304 y 412);
//! - un único rango de bytes (`Range` e `If-Range`: 206 y 416); varios rangos se ignoran.
//!
//! Si el archivo no se sirve, el pedido sigue de largo (`None`), como el `_next` del middleware.

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::body::Body;
use axum::http::header::{
    ACCEPT_RANGES, CONTENT_LENGTH, CONTENT_RANGE, CONTENT_TYPE, ETAG, IF_MATCH, IF_MODIFIED_SINCE,
    IF_NONE_MATCH, IF_RANGE, IF_UNMODIFIED_SINCE, LAST_MODIFIED, RANGE,
};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode};
use axum::response::Response;

use crate::utils::ruta_web::SEPARADORES;

/// Segundos entre el 1/1/1601 (origen de `DateTime.ToFileTime`) y el 1/1/1970.
const DE_1601_A_1970: u64 = 11_644_473_600;

/// Un archivo encontrado, con los datos que usa ASP.NET para las condiciones del pedido.
pub struct Archivo {
    ruta: PathBuf,
    largo: u64,
    /// Última modificación, en segundos (ASP.NET descarta las fracciones).
    modificado: u64,
    etag: String,
}

/// Busca `subruta` (ya decodificada) dentro de `raiz`, como `PhysicalFileProvider.GetFileInfo`: sin `..`,
/// sin carpetas y sin archivos ocultos. Además rechaza `:` (unidades y flujos alternativos de Windows).
pub async fn buscar(raiz: &Path, subruta: &str) -> Option<Archivo> {
    let mut ruta = raiz.to_path_buf();
    let mut nombre = None;
    for parte in subruta.split(SEPARADORES) {
        match parte {
            "" | "." => {}
            ".." => return None,
            p if p.contains(':') || p.chars().any(char::is_control) => return None,
            p => {
                ruta.push(p);
                nombre = Some(p);
            }
        }
    }
    if nombre?.starts_with('.') {
        return None;
    }
    let datos = tokio::fs::metadata(&ruta).await.ok()?;
    if !datos.is_file() || oculto_o_de_sistema(&datos) {
        return None;
    }
    let modificado = datos
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()?
        .as_secs();
    let largo = datos.len();
    // ETag de ASP.NET: hora de modificación (en el formato de archivo de Windows) XOR largo, en hexadecimal.
    let hora_de_archivo = (modificado + DE_1601_A_1970) as i64 * 10_000_000;
    let etag = format!("\"{:x}\"", hora_de_archivo ^ largo as i64);
    Some(Archivo {
        ruta,
        largo,
        modificado,
        etag,
    })
}

#[cfg(windows)]
fn oculto_o_de_sistema(datos: &std::fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const OCULTO: u32 = 0x2;
    const DE_SISTEMA: u32 = 0x4;
    datos.file_attributes() & (OCULTO | DE_SISTEMA) != 0
}

#[cfg(not(windows))]
fn oculto_o_de_sistema(_: &std::fs::Metadata) -> bool {
    false
}

/// Estados de las condiciones del pedido; gana el mayor (`PreconditionState` de ASP.NET).
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Condicion {
    SinDatos,
    NoModificado,
    Procesar,
    Fallida,
}

/// Una etiqueta de `If-Match` / `If-None-Match`.
struct Etiqueta<'a> {
    valor: &'a str,
    debil: bool,
}

/// La lista de etiquetas de la cabecera (`*` es `Some(vec![])` con `cualquiera`). Lo que no se puede leer
/// se saltea, como el lector no estricto de ASP.NET.
fn etiquetas<'a>(
    cabeceras: &'a HeaderMap,
    nombre: axum::http::HeaderName,
) -> (Vec<Etiqueta<'a>>, bool) {
    let mut lista = Vec::new();
    let mut cualquiera = false;
    for valor in cabeceras.get_all(nombre) {
        let Ok(texto) = valor.to_str() else { continue };
        for parte in texto.split(',').map(str::trim) {
            if parte == "*" {
                cualquiera = true;
            } else if let Some(etiqueta) = leer_etiqueta(parte) {
                lista.push(etiqueta);
            }
        }
    }
    (lista, cualquiera)
}

fn leer_etiqueta(texto: &str) -> Option<Etiqueta<'_>> {
    let (debil, resto) = match texto.strip_prefix("W/") {
        Some(resto) => (true, resto),
        None => (false, texto),
    };
    let valido = resto.len() >= 2
        && resto.starts_with('"')
        && resto.ends_with('"')
        && !resto[1..resto.len() - 1].contains('"');
    valido.then_some(Etiqueta {
        valor: resto,
        debil,
    })
}

/// Una fecha HTTP de la cabecera, en segundos desde 1970 (`None` si falta o no se puede leer).
fn fecha(cabeceras: &HeaderMap, nombre: axum::http::HeaderName) -> Option<u64> {
    let texto = cabeceras.get(nombre)?.to_str().ok()?;
    let fecha = httpdate::parse_http_date(texto.trim()).ok()?;
    Some(fecha.duration_since(UNIX_EPOCH).ok()?.as_secs())
}

/// El rango pedido, ya ajustado al largo del archivo (`RangeHelper` de ASP.NET):
/// `None` = no es un pedido de rango; `Some(None)` = rango imposible (416); `Some(Some((desde, hasta)))`.
fn rango(cabeceras: &HeaderMap, largo: u64) -> Option<Option<(u64, u64)>> {
    let mut valores = cabeceras.get_all(RANGE).iter();
    let texto = valores.next()?.to_str().ok()?;
    // Varios rangos no se atienden (se responde el archivo entero), como en ASP.NET.
    if valores.next().is_some() || texto.contains(',') {
        return None;
    }
    // La unidad puede ser cualquier palabra: ASP.NET no revisa que sea "bytes".
    let (unidad, especificacion) = texto.split_once('=')?;
    let unidad = unidad.trim();
    if unidad.is_empty() || !unidad.bytes().all(es_caracter_de_palabra) {
        return None;
    }
    let (desde, hasta) = especificacion.trim().split_once('-')?;
    let numero = |t: &str| -> Result<Option<u64>, ()> {
        let t = t.trim();
        if t.is_empty() {
            Ok(None)
        } else if t.bytes().all(|b| b.is_ascii_digit()) {
            t.parse().map(Some).map_err(|_| ())
        } else {
            Err(())
        }
    };
    let (desde, hasta) = (numero(desde).ok()?, numero(hasta).ok()?);
    match (desde, hasta) {
        (None, None) => return None,
        (Some(d), Some(h)) if d > h => return None,
        _ => {}
    }
    if largo == 0 {
        return Some(None);
    }
    Some(match (desde, hasta) {
        (Some(d), _) if d >= largo => None,
        (Some(d), h) => Some((d, h.map_or(largo - 1, |h| h.min(largo - 1)))),
        // "-N": los últimos N bytes
        (None, Some(0)) => None,
        (None, Some(n)) => {
            let n = n.min(largo);
            Some((largo - n, largo - 1))
        }
        (None, None) => None,
    })
}

fn es_caracter_de_palabra(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b"!#$%&'*+-.^_`|~".contains(&b)
}

/// Responde el pedido con el archivo, como `StaticFileContext.ServeStaticFile`: 200, 206, 304, 412 o 416.
/// `preparar` agrega las cabeceras propias (el `OnPrepareResponse` de C#) en todas esas respuestas.
/// `None` si el archivo ya no se puede leer (el pedido sigue de largo).
pub async fn responder(
    archivo: &Archivo,
    tipo: &'static str,
    metodo: &Method,
    cabeceras: &HeaderMap,
    preparar: impl FnOnce(&mut HeaderMap),
) -> Option<Response> {
    let condicion = condicion(archivo, cabeceras);
    let es_get = metodo == Method::GET;
    let mut rango_pedido = if es_get {
        rango(cabeceras, archivo.largo)
    } else {
        None
    };
    if rango_pedido.is_some() && !vale_el_rango(archivo, cabeceras) {
        rango_pedido = None;
    }

    let (estado, cuerpo, rango_respondido) = match condicion {
        Condicion::NoModificado => (StatusCode::NOT_MODIFIED, Vec::new(), None),
        Condicion::Fallida => (StatusCode::PRECONDITION_FAILED, Vec::new(), None),
        Condicion::SinDatos | Condicion::Procesar if !es_get => (StatusCode::OK, Vec::new(), None),
        Condicion::SinDatos | Condicion::Procesar => match rango_pedido {
            Some(None) => (StatusCode::RANGE_NOT_SATISFIABLE, Vec::new(), None),
            Some(Some((desde, hasta))) => {
                let contenido = tokio::fs::read(&archivo.ruta).await.ok()?;
                let parte = contenido.get(desde as usize..=hasta as usize)?.to_vec();
                (StatusCode::PARTIAL_CONTENT, parte, Some((desde, hasta)))
            }
            None => {
                let contenido = tokio::fs::read(&archivo.ruta).await.ok()?;
                (StatusCode::OK, contenido, None)
            }
        },
    };

    let mut respuesta = Response::new(Body::from(cuerpo));
    *respuesta.status_mut() = estado;
    let h = respuesta.headers_mut();
    match rango_respondido {
        Some((desde, hasta)) => {
            poner(
                h,
                CONTENT_RANGE,
                format!("bytes {desde}-{hasta}/{}", archivo.largo),
            );
            poner(h, CONTENT_LENGTH, (hasta - desde + 1).to_string());
        }
        None if estado == StatusCode::RANGE_NOT_SATISFIABLE => {
            poner(h, CONTENT_RANGE, format!("bytes */{}", archivo.largo));
        }
        None => {}
    }
    // Hasta el 304 van el tipo y las etiquetas; el 412 y el 416, no.
    if estado.as_u16() < 400 {
        h.insert(CONTENT_TYPE, HeaderValue::from_static(tipo));
        poner(h, LAST_MODIFIED, fecha_http(archivo.modificado));
        poner(h, ETAG, archivo.etag.clone());
        h.insert(ACCEPT_RANGES, HeaderValue::from_static("bytes"));
    }
    if estado == StatusCode::OK {
        poner(h, CONTENT_LENGTH, archivo.largo.to_string());
    }
    preparar(h);
    Some(respuesta)
}

/// `ComputeIfMatch` + `ComputeIfModifiedSince` de ASP.NET: el mayor de los cuatro estados.
fn condicion(archivo: &Archivo, cabeceras: &HeaderMap) -> Condicion {
    let mut estado = Condicion::SinDatos;

    let (lista, cualquiera) = etiquetas(cabeceras, IF_MATCH);
    if cualquiera || !lista.is_empty() {
        let coincide = cualquiera || lista.iter().any(|e| !e.debil && e.valor == archivo.etag);
        estado = estado.max(if coincide {
            Condicion::Procesar
        } else {
            Condicion::Fallida
        });
    }

    // También con comparación fuerte (verificado contra ASP.NET: `W/"…"` no da 304), aunque la
    // norma pide la débil para If-None-Match.
    let (lista, cualquiera) = etiquetas(cabeceras, IF_NONE_MATCH);
    if cualquiera || !lista.is_empty() {
        let coincide = cualquiera || lista.iter().any(|e| !e.debil && e.valor == archivo.etag);
        estado = estado.max(if coincide {
            Condicion::NoModificado
        } else {
            Condicion::Procesar
        });
    }

    let ahora = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or(Duration::ZERO)
        .as_secs();
    if let Some(desde) = fecha(cabeceras, IF_MODIFIED_SINCE).filter(|f| *f <= ahora) {
        estado = estado.max(if desde < archivo.modificado {
            Condicion::Procesar
        } else {
            Condicion::NoModificado
        });
    }
    if let Some(hasta) = fecha(cabeceras, IF_UNMODIFIED_SINCE).filter(|f| *f <= ahora) {
        estado = estado.max(if hasta >= archivo.modificado {
            Condicion::Procesar
        } else {
            Condicion::Fallida
        });
    }
    estado
}

/// `If-Range`: si el archivo cambió desde esa fecha, o la etiqueta no coincide, se responde entero.
fn vale_el_rango(archivo: &Archivo, cabeceras: &HeaderMap) -> bool {
    let Some(texto) = cabeceras.get(IF_RANGE).and_then(|v| v.to_str().ok()) else {
        return true;
    };
    let texto = texto.trim();
    if let Some(etiqueta) = leer_etiqueta(texto) {
        return !etiqueta.debil && etiqueta.valor == archivo.etag;
    }
    match httpdate::parse_http_date(texto) {
        Ok(fecha) => {
            let segundos = fecha.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
            archivo.modificado <= segundos
        }
        Err(_) => true,
    }
}

fn fecha_http(segundos: u64) -> String {
    httpdate::fmt_http_date(UNIX_EPOCH + Duration::from_secs(segundos))
}

fn poner(h: &mut HeaderMap, nombre: axum::http::HeaderName, valor: String) {
    if let Ok(valor) = HeaderValue::try_from(valor) {
        h.insert(nombre, valor);
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn cabeceras(pares: &[(&'static str, &'static str)]) -> HeaderMap {
        let mut h = HeaderMap::new();
        for (n, v) in pares {
            h.append(*n, HeaderValue::from_static(v));
        }
        h
    }

    fn archivo() -> Archivo {
        Archivo {
            ruta: PathBuf::new(),
            largo: 81,
            // Sun, 13 Dec 2026 18:59:44 GMT
            modificado: 1_797_188_384,
            etag: "\"1dd8b341d78d051\"".into(),
        }
    }

    #[test]
    fn la_etiqueta_y_la_fecha_son_las_de_aspnet() {
        // los valores que dio C# para robots.txt (81 bytes, modificado el 13/12/2026 a las 18:59:44 UTC)
        let hora = (1_797_188_384 + DE_1601_A_1970) as i64 * 10_000_000;
        assert_eq!(format!("\"{:x}\"", hora ^ 81), "\"1dd8b341d78d051\"");
        assert_eq!(fecha_http(1_797_188_384), "Sun, 13 Dec 2026 18:59:44 GMT");
    }

    #[test]
    fn rangos_como_aspnet() {
        let r = |v: &'static str| rango(&cabeceras(&[("range", v)]), 81);
        assert_eq!(r("bytes=0-3"), Some(Some((0, 3))));
        assert_eq!(r("items=0-3"), Some(Some((0, 3))));
        assert_eq!(r("bytes=76-"), Some(Some((76, 80))));
        assert_eq!(r("bytes=0-1000"), Some(Some((0, 80))));
        assert_eq!(r("bytes=-5"), Some(Some((76, 80))));
        assert_eq!(r("bytes=-500"), Some(Some((0, 80))));
        assert_eq!(r("bytes=100-"), Some(None));
        assert_eq!(r("bytes=-0"), Some(None));
        assert_eq!(r("bytes=0-1,3-4"), None);
        assert_eq!(r("bytes=5-3"), None);
        assert_eq!(r("bytes=a-b"), None);
        assert_eq!(r("bytes"), None);
        assert_eq!(r("bytes=-"), None);
        assert_eq!(rango(&cabeceras(&[("range", "bytes=0-3")]), 0), Some(None));
        assert_eq!(rango(&HeaderMap::new(), 81), None);
    }

    #[test]
    fn condiciones_como_aspnet() {
        let a = archivo();
        let c = |pares: &[(&'static str, &'static str)]| condicion(&a, &cabeceras(pares));
        assert!(c(&[]) == Condicion::SinDatos);
        assert!(c(&[("if-none-match", "\"1dd8b341d78d051\"")]) == Condicion::NoModificado);
        assert!(c(&[("if-none-match", "W/\"1dd8b341d78d051\"")]) == Condicion::Procesar);
        assert!(c(&[("if-none-match", "\"otra\", *")]) == Condicion::NoModificado);
        assert!(c(&[("if-none-match", "\"otra\"")]) == Condicion::Procesar);
        assert!(c(&[("if-match", "\"nada\"")]) == Condicion::Fallida);
        assert!(c(&[("if-match", "W/\"1dd8b341d78d051\"")]) == Condicion::Fallida);
        assert!(c(&[("if-match", "\"1dd8b341d78d051\"")]) == Condicion::Procesar);
        assert!(
            c(&[("if-modified-since", "Sun, 13 Dec 2026 18:59:44 GMT")]) == Condicion::NoModificado
        );
        assert!(
            c(&[("if-modified-since", "Sun, 13 Dec 2026 18:59:43 GMT")]) == Condicion::Procesar
        );
        assert!(
            c(&[("if-unmodified-since", "Sun, 13 Dec 2020 18:59:44 GMT")]) == Condicion::Fallida
        );
        // una fecha que no se puede leer no cuenta
        assert!(c(&[("if-modified-since", "ayer")]) == Condicion::SinDatos);
        // gana el mayor: la etiqueta dice "no cambió" pero la fecha dice "cambió"
        assert!(
            c(&[
                ("if-none-match", "\"1dd8b341d78d051\""),
                ("if-modified-since", "Sun, 13 Dec 2026 18:00:00 GMT"),
            ]) == Condicion::Procesar
        );
    }

    #[test]
    fn if_range_con_etiqueta_o_fecha() {
        let a = archivo();
        let v = |valor: &'static str| vale_el_rango(&a, &cabeceras(&[("if-range", valor)]));
        assert!(vale_el_rango(&a, &HeaderMap::new()));
        assert!(v("\"1dd8b341d78d051\""));
        assert!(!v("W/\"1dd8b341d78d051\""));
        assert!(!v("\"otra\""));
        assert!(v("Sun, 13 Dec 2026 18:59:44 GMT"));
        assert!(!v("Sun, 13 Dec 2026 18:59:43 GMT"));
    }
}
