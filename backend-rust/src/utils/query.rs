//! Parámetros de la query string con las reglas del model binding de ASP.NET para un parámetro simple
//! de una acción (`[FromQuery] long? despuesDe`, `[FromQuery] EstadoEntrega? estado`):
//! - el nombre no distingue mayúsculas;
//! - si viene repetido, vale el primero, pero el mensaje de error muestra todos separados por coma;
//! - vacío o sólo espacios es como si no viniera;
//! - un valor que no se puede convertir da 400 con `"The value '...' is not valid."`.

use indexmap::IndexMap;

use crate::errors::ErrorApi;

/// El valor de un parámetro: el primero (el que se usa) y todos juntos (el que se muestra en el error).
pub struct Valor<'a> {
    pub primero: &'a str,
    pub intentado: String,
}

/// El parámetro `nombre`, si vino con algo que no sea vacío o espacios.
pub fn valor<'a>(pares: &'a [(String, String)], nombre: &str) -> Option<Valor<'a>> {
    let valores: Vec<&str> = pares
        .iter()
        .filter(|(clave, _)| clave.eq_ignore_ascii_case(nombre))
        .map(|(_, valor)| valor.as_str())
        .collect();
    let primero = *valores.first()?;
    if primero.trim().is_empty() {
        return None;
    }
    Some(Valor {
        primero,
        intentado: valores.join(","),
    })
}

/// Error de validación de un parámetro de la acción, con la clave tal como se llama el parámetro.
pub fn error(parametro: &str, mensaje: String) -> ErrorApi {
    ErrorApi::Validacion(IndexMap::from([(parametro.to_string(), vec![mensaje])]))
}

/// No se pudo convertir el valor.
pub fn no_valido(parametro: &str, intentado: &str) -> ErrorApi {
    error(parametro, format!("The value '{intentado}' is not valid."))
}

/// Como `Int64Converter` de .NET (el que usa el model binding): se recortan los espacios; con `0x`, `&h`
/// o `#` adelante es hexadecimal (16 dígitos con el bit alto da un negativo); si no, signo opcional y
/// dígitos.
pub fn entero_largo(texto: &str) -> Option<i64> {
    let texto = texto.trim();
    let hexadecimal = texto
        .strip_prefix('#')
        .or_else(|| prefijo_sin_mayusculas(texto, "0x"))
        .or_else(|| prefijo_sin_mayusculas(texto, "&h"));
    if let Some(digitos) = hexadecimal {
        if digitos.is_empty() || !digitos.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None;
        }
        // reinterpreta los 64 bits, como `Convert.ToInt64(texto, 16)`
        return u64::from_str_radix(digitos, 16)
            .ok()
            .map(|n| i64::from_ne_bytes(n.to_ne_bytes()));
    }
    let sin_signo = texto.strip_prefix(['+', '-']).unwrap_or(texto);
    if sin_signo.is_empty() || !sin_signo.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    texto.strip_prefix('+').unwrap_or(texto).parse().ok()
}

fn prefijo_sin_mayusculas<'a>(texto: &'a str, prefijo: &str) -> Option<&'a str> {
    let cabeza = texto.get(..prefijo.len())?;
    cabeza
        .eq_ignore_ascii_case(prefijo)
        .then(|| &texto[prefijo.len()..])
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn pares(lista: &[(&str, &str)]) -> Vec<(String, String)> {
        lista
            .iter()
            .map(|(a, b)| (a.to_string(), b.to_string()))
            .collect()
    }

    #[test]
    fn el_primero_vale_y_el_error_muestra_todos() {
        let p = pares(&[("DespuesDe", "5"), ("despuesde", "x")]);
        let v = valor(&p, "despuesDe").unwrap();
        assert_eq!(v.primero, "5");
        assert_eq!(v.intentado, "5,x");
        assert!(valor(&pares(&[("despuesDe", "  ")]), "despuesDe").is_none());
        assert!(valor(&pares(&[("otro", "1")]), "despuesDe").is_none());
    }

    #[test]
    fn enteros_largos_como_en_dotnet() {
        assert_eq!(entero_largo("42"), Some(42));
        assert_eq!(entero_largo(" +7 "), Some(7));
        assert_eq!(entero_largo("-3"), Some(-3));
        assert_eq!(entero_largo("0x10"), Some(16));
        assert_eq!(entero_largo("&HfF"), Some(255));
        assert_eq!(entero_largo("#a"), Some(10));
        assert_eq!(entero_largo("0xFFFFFFFFFFFFFFFF"), Some(-1));
        assert_eq!(entero_largo("9223372036854775807"), Some(i64::MAX));
        for malo in [
            "abc",
            "1.5",
            "9223372036854775808",
            "0x",
            "0x1G",
            "- 1",
            "1e3",
            "",
        ] {
            assert_eq!(entero_largo(malo), None, "{malo:?}");
        }
    }
}
