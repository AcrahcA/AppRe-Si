//! La ruta de un pedido como la ve ASP.NET (`HttpRequest.Path`) y las comparaciones que usa su ruteo.

/// Separadores de carpetas del sistema, como `Path.DirectorySeparatorChar` y `AltDirectorySeparatorChar`
/// de .NET: en Windows también la barra invertida.
pub const SEPARADORES: &[char] = if cfg!(windows) { &['/', '\\'] } else { &['/'] };

/// La ruta como la entrega Kestrel en `Request.Path`: con los `%XX` decodificados (salvo `%2F`, que queda
/// escrito así dentro del segmento; y los que no forman UTF-8 válido, que también quedan como estaban) y
/// sin segmentos `.` ni `..`. `None` si hay un carácter nulo (Kestrel responde 400 a esos pedidos).
pub fn decodificada(cruda: &str) -> Option<String> {
    let bytes = cruda.as_bytes();
    let mut salida = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match secuencia(bytes, i) {
            Some((decodificado, largo)) => {
                salida.extend_from_slice(&decodificado);
                i += largo;
            }
            None => {
                salida.push(bytes[i]);
                i += 1;
            }
        }
    }
    // Lo que no se decodificó quedó tal cual (texto ASCII o el UTF-8 que ya traía la ruta).
    let texto = String::from_utf8(salida).ok()?;
    if texto.contains('\0') {
        return None;
    }
    Some(sin_segmentos_de_puntos(&texto))
}

/// Un carácter escrito con `%XX` (uno a cuatro bytes de UTF-8) que empieza en `inicio`: los bytes y cuántos
/// caracteres de la ruta ocupa. `None` si ahí no hay uno válido (o es `%2F`).
fn secuencia(bytes: &[u8], inicio: usize) -> Option<(Vec<u8>, usize)> {
    let byte_en = |i: usize| -> Option<u8> {
        if *bytes.get(i)? != b'%' {
            return None;
        }
        let alto = (*bytes.get(i + 1)? as char).to_digit(16)?;
        let bajo = (*bytes.get(i + 2)? as char).to_digit(16)?;
        Some(((alto << 4) | bajo) as u8)
    };
    let primero = byte_en(inicio)?;
    if primero == b'/' {
        return None;
    }
    let cantidad = match primero {
        0x00..=0x7F => 1,
        _ if primero & 0xE0 == 0xC0 => 2,
        _ if primero & 0xF0 == 0xE0 => 3,
        _ if primero & 0xF8 == 0xF0 => 4,
        _ => return None,
    };
    let decodificado = (0..cantidad)
        .map(|n| byte_en(inicio + 3 * n))
        .collect::<Option<Vec<u8>>>()?;
    std::str::from_utf8(&decodificado).ok()?;
    Some((decodificado, 3 * cantidad))
}

/// Saca los segmentos `.` y `..` como `PathNormalizer.RemoveDotSegments` de Kestrel (RFC 3986, 5.2.4).
fn sin_segmentos_de_puntos(ruta: &str) -> String {
    let Some(resto) = ruta.strip_prefix('/') else {
        return ruta.to_string();
    };
    let segmentos: Vec<&str> = resto.split('/').collect();
    let mut salida: Vec<&str> = Vec::with_capacity(segmentos.len());
    for (i, segmento) in segmentos.iter().enumerate() {
        let ultimo = i + 1 == segmentos.len();
        match *segmento {
            "." => {}
            ".." => {
                salida.pop();
            }
            otro => {
                salida.push(otro);
                continue;
            }
        }
        // "/a/b/.." queda "/a/": la carpeta, con la barra final
        if ultimo {
            salida.push("");
        }
    }
    format!("/{}", salida.join("/"))
}

/// `PathString.StartsWithSegments` (sin distinguir mayúsculas): la ruta es `prefijo` o sigue con `/`.
pub fn empieza_con(ruta: &str, prefijo: &str) -> bool {
    let (r, p) = (ruta.as_bytes(), prefijo.as_bytes());
    r.len() >= p.len()
        && r[..p.len()].eq_ignore_ascii_case(p)
        && (r.len() == p.len() || r[p.len()] == b'/')
}

/// Lo contrario de la restricción `nonfile` del ruteo de ASP.NET (`FileNameRouteConstraint.IsFileName`):
/// el último segmento tiene un punto seguido de algo que no es otro punto (`logo.svg`, `.env`).
pub fn parece_archivo(ruta: &str) -> bool {
    let ultimo = ruta.rsplit('/').next().unwrap_or_default();
    ultimo
        .find('.')
        .is_some_and(|i| ultimo[i + 1..].bytes().any(|b| b != b'.'))
}

/// `Path.HasExtension` de .NET: hay un punto, que no es el último carácter, después del último separador.
pub fn tiene_extension(ruta: &str) -> bool {
    let nombre = ruta.rsplit(SEPARADORES).next().unwrap_or_default();
    nombre.rfind('.').is_some_and(|i| i + 1 < nombre.len())
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn decodifica_como_kestrel() {
        assert_eq!(
            decodificada("/fotos/a%20b.png").as_deref(),
            Some("/fotos/a b.png")
        );
        assert_eq!(decodificada("/ap%70/").as_deref(), Some("/app/"));
        assert_eq!(decodificada("/caf%C3%A9").as_deref(), Some("/café"));
        // %2F no se decodifica: sigue siendo parte del segmento
        assert_eq!(decodificada("/a%2Fb").as_deref(), Some("/a%2Fb"));
        assert_eq!(decodificada("/a%2fb").as_deref(), Some("/a%2fb"));
        // un % que no es de un par hexadecimal queda como está
        assert_eq!(decodificada("/100%").as_deref(), Some("/100%"));
        assert_eq!(decodificada("/%zz").as_deref(), Some("/%zz"));
        // lo que no forma UTF-8 válido también queda como está
        assert_eq!(decodificada("/%FF").as_deref(), Some("/%FF"));
        assert_eq!(decodificada("/%C3x").as_deref(), Some("/%C3x"));
        assert_eq!(decodificada("/a%00b"), None);
    }

    #[test]
    fn saca_los_segmentos_de_puntos() {
        assert_eq!(
            decodificada("/app/../index.html").as_deref(),
            Some("/index.html")
        );
        assert_eq!(decodificada("/a/./b").as_deref(), Some("/a/b"));
        assert_eq!(decodificada("/a/b/..").as_deref(), Some("/a/"));
        assert_eq!(decodificada("/a/b/.").as_deref(), Some("/a/b/"));
        assert_eq!(
            decodificada("/../../etc/passwd").as_deref(),
            Some("/etc/passwd")
        );
        assert_eq!(decodificada("/%2E%2E/x").as_deref(), Some("/x"));
        assert_eq!(decodificada("/").as_deref(), Some("/"));
        assert_eq!(decodificada("/..").as_deref(), Some("/"));
        assert_eq!(decodificada("//x").as_deref(), Some("//x"));
        assert_eq!(decodificada("/a..b/c.").as_deref(), Some("/a..b/c."));
    }

    #[test]
    fn segmentos_sin_distinguir_mayusculas() {
        assert!(empieza_con("/app", "/app"));
        assert!(empieza_con("/APP/x", "/app"));
        assert!(empieza_con("/app/", "/app"));
        assert!(!empieza_con("/application", "/app"));
        assert!(!empieza_con("/ap", "/app"));
        assert!(empieza_con("/uploads/entregas/a.jpg", "/uploads"));
        assert!(!empieza_con("/ápi", "/api"));
    }

    #[test]
    fn que_parece_un_archivo() {
        assert!(parece_archivo("/logo.svg"));
        assert!(parece_archivo("/app/manifest.webmanifest"));
        assert!(parece_archivo("/.env"));
        assert!(parece_archivo("/a.b."));
        assert!(!parece_archivo("/"));
        assert!(!parece_archivo("/admin"));
        assert!(!parece_archivo("/app/"));
        assert!(!parece_archivo("/foo."));
        assert!(!parece_archivo("/a.."));
        assert!(!parece_archivo("/carpeta.v2/pagina"));
        assert!(!parece_archivo("/api/entregas/1"));
        assert!(parece_archivo("/api/entregas/1.5"));
    }

    #[test]
    fn extension_como_dotnet() {
        assert!(tiene_extension("/robots.txt"));
        assert!(tiene_extension("/a/b.c"));
        assert!(!tiene_extension("/a.b/c"));
        assert!(!tiene_extension("/foo."));
        assert!(!tiene_extension("/"));
        assert!(!tiene_extension("/admin"));
    }
}
