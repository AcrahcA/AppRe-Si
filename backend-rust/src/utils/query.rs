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

/// Un parámetro de un tipo que no acepta null (`[FromQuery] bool valor`, `int pagina = 1`): si no vino,
/// `None` (vale el valor por defecto); vacío o sólo espacios no es "no vino" sino un valor que falta, y
/// ASP.NET responde 400 con `"The value '' is invalid."`.
pub fn requerido<'a>(
    pares: &'a [(String, String)],
    nombre: &str,
) -> Result<Option<Valor<'a>>, ErrorApi> {
    let valores: Vec<&str> = pares
        .iter()
        .filter(|(clave, _)| clave.eq_ignore_ascii_case(nombre))
        .map(|(_, valor)| valor.as_str())
        .collect();
    let Some(primero) = valores.first().copied() else {
        return Ok(None);
    };
    let intentado = valores.join(",");
    if primero.trim().is_empty() {
        return Err(error(
            nombre,
            format!("The value '{intentado}' is invalid."),
        ));
    }
    Ok(Some(Valor { primero, intentado }))
}

/// Error de validación de un parámetro de la acción, con la clave tal como se llama el parámetro.
pub fn error(parametro: &str, mensaje: String) -> ErrorApi {
    ErrorApi::Validacion(IndexMap::from([(parametro.to_string(), vec![mensaje])]))
}

/// No se pudo convertir el valor.
pub fn no_valido(parametro: &str, intentado: &str) -> ErrorApi {
    error(parametro, format!("The value '{intentado}' is not valid."))
}

/// Junta los errores de varios parámetros de una acción en una sola respuesta (el orden en que salen
/// lo pone `errors::orden_de_claves`, como en ASP.NET).
pub fn juntar(errores: impl IntoIterator<Item = ErrorApi>) -> ErrorApi {
    let mut todos = IndexMap::new();
    for e in errores {
        if let ErrorApi::Validacion(campos) = e {
            todos.extend(campos);
        }
    }
    ErrorApi::Validacion(todos)
}

/// Como `Int64Converter` de .NET (el que usa el model binding): se recortan los espacios; con `0x`, `&h`
/// o `#` adelante es hexadecimal (16 dígitos con el bit alto da un negativo); si no, signo opcional y
/// dígitos.
pub fn entero_largo(texto: &str) -> Option<i64> {
    convertir_entero(texto, 64)
}

/// Como `Int32Converter` de .NET: las mismas reglas que `entero_largo`, con 32 bits.
pub fn entero(texto: &str) -> Option<i32> {
    convertir_entero(texto, 32).and_then(|n| i32::try_from(n).ok())
}

/// Como `BooleanConverter` de .NET: "true" o "false" sin importar mayúsculas, con espacios alrededor.
pub fn booleano(texto: &str) -> Option<bool> {
    let texto = texto.trim();
    if texto.eq_ignore_ascii_case("true") {
        Some(true)
    } else if texto.eq_ignore_ascii_case("false") {
        Some(false)
    } else {
        None
    }
}

fn convertir_entero(texto: &str, bits: u32) -> Option<i64> {
    let texto = texto.trim();
    let hexadecimal = texto
        .strip_prefix('#')
        .or_else(|| prefijo_sin_mayusculas(texto, "0x"))
        .or_else(|| prefijo_sin_mayusculas(texto, "&h"));
    if let Some(digitos) = hexadecimal {
        if digitos.is_empty() || !digitos.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None;
        }
        // reinterpreta los bits, como `Convert.ToInt64(texto, 16)` / `Convert.ToInt32(texto, 16)`
        let n = u64::from_str_radix(digitos, 16).ok()?;
        return if bits == 32 {
            u32::try_from(n)
                .ok()
                .map(|n| i64::from(i32::from_ne_bytes(n.to_ne_bytes())))
        } else {
            Some(i64::from_ne_bytes(n.to_ne_bytes()))
        };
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

    #[test]
    fn enteros_y_booleanos_como_en_dotnet() {
        assert_eq!(entero(" 12 "), Some(12));
        assert_eq!(entero("0xFFFFFFFF"), Some(-1));
        assert_eq!(entero("2147483647"), Some(i32::MAX));
        assert_eq!(entero("2147483648"), None);
        assert_eq!(entero("0x100000000"), None);
        assert_eq!(booleano(" TRUE "), Some(true));
        assert_eq!(booleano("False"), Some(false));
        assert_eq!(booleano("1"), None);
    }

    #[test]
    fn requerido_vacio_es_un_error_y_los_errores_salen_al_reves() {
        assert!(requerido(&pares(&[]), "valor").unwrap().is_none());
        assert_eq!(
            requerido(&pares(&[("Valor", "si")]), "valor")
                .unwrap()
                .unwrap()
                .primero,
            "si"
        );
        let Err(ErrorApi::Validacion(e)) = requerido(&pares(&[("valor", " ")]), "valor") else {
            panic!("vacío debería ser un error");
        };
        assert_eq!(e["valor"], ["The value ' ' is invalid."]);

        let ErrorApi::Validacion(e) =
            juntar([no_valido("escuelaId", "x"), no_valido("pagina", "y")])
        else {
            panic!();
        };
        assert_eq!(e.keys().collect::<Vec<_>>(), ["escuelaId", "pagina"]);
    }
}
