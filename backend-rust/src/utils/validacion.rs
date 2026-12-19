//! Reglas de validación con los mismos mensajes que los atributos de ASP.NET (`[Required]`,
//! `[StringLength]`, `[RegularExpression]`). Los campos van en snake_case; en la respuesta salen en PascalCase.

use std::borrow::Cow;

use validator::{ValidationError, ValidationErrors};

use crate::errors::pascal;

/// Agrega un error al campo (los campos salen en el orden de ASP.NET, ver `errors::orden_de_claves`).
pub fn agregar(
    errores: &mut ValidationErrors,
    campo: &'static str,
    mensaje: impl Into<Cow<'static, str>>,
) {
    errores.add(
        campo,
        ValidationError::new("invalido").with_message(mensaje.into()),
    );
}

/// El resultado de validar: `Ok` si no hubo errores.
pub fn resultado(errores: ValidationErrors) -> Result<(), ValidationErrors> {
    if errores.is_empty() {
        Ok(())
    } else {
        Err(errores)
    }
}

/// El `[Required]` que ASP.NET agrega solo a una propiedad que en C# no acepta null (`string Direccion`,
/// `string[] NombresEtapas`): falla sólo si vino `null` o no vino; un texto vacío vale (lo crea con
/// `AllowEmptyStrings = true`).
pub fn no_nulo(errores: &mut ValidationErrors, campo: &'static str, presente: bool) {
    if !presente {
        agregar(
            errores,
            campo,
            format!("The {} field is required.", pascal(campo)),
        );
    }
}

/// `[Required]`: un texto vacío o sólo con espacios no vale. Devuelve `true` si el campo está presente
/// (ASP.NET no aplica las demás reglas a un campo que no vino).
pub fn requerido(errores: &mut ValidationErrors, campo: &'static str, valor: &str) -> bool {
    if valor.trim().is_empty() {
        agregar(
            errores,
            campo,
            format!("The {} field is required.", pascal(campo)),
        );
        false
    } else {
        true
    }
}

/// `[StringLength(max, MinimumLength = min)]`.
pub fn largo(
    errores: &mut ValidationErrors,
    campo: &'static str,
    valor: &str,
    min: usize,
    max: usize,
) {
    let n = valor.chars().count();
    if n < min || n > max {
        agregar(
            errores,
            campo,
            format!(
                "The field {} must be a string with a minimum length of {min} and a maximum length of {max}.",
                pascal(campo)
            ),
        );
    }
}

/// `[Required]` y `[StringLength(max, MinimumLength = min)]` juntos, como los corre ASP.NET (todos los
/// atributos, uno después del otro): `[Required]` falla con null, vacío o sólo espacios; `[StringLength]` no
/// revisa null (`None`) pero sí el texto vacío o con espacios ("" da los dos mensajes).
pub fn requerido_con_largo(
    errores: &mut ValidationErrors,
    campo: &'static str,
    valor: Option<&str>,
    min: usize,
    max: usize,
) {
    requerido(errores, campo, valor.unwrap_or_default());
    if let Some(valor) = valor {
        largo(errores, campo, valor, min, max);
    }
}

/// `[StringLength(max)]` (sin mínimo).
pub fn largo_maximo(errores: &mut ValidationErrors, campo: &'static str, valor: &str, max: usize) {
    if valor.chars().count() > max {
        agregar(
            errores,
            campo,
            format!(
                "The field {} must be a string with a maximum length of {max}.",
                pascal(campo)
            ),
        );
    }
}

/// `[Range(min, max)]` de enteros.
pub fn rango(errores: &mut ValidationErrors, campo: &'static str, valor: i64, min: i64, max: i64) {
    if valor < min || valor > max {
        agregar(
            errores,
            campo,
            format!(
                "The field {} must be between {min} and {max}.",
                pascal(campo)
            ),
        );
    }
}

/// `[RegularExpression(patron)]`. `cumple` dice si el valor entero coincide con el patrón (se calcula
/// afuera para no sumar un motor de expresiones regulares). Como en ASP.NET, un texto vacío no se revisa
/// (eso le toca a `[Required]`).
pub fn expresion_regular(
    errores: &mut ValidationErrors,
    campo: &'static str,
    valor: &str,
    patron: &str,
    cumple: bool,
) {
    if !valor.is_empty() && !cumple {
        agregar(
            errores,
            campo,
            format!(
                "The field {} must match the regular expression '{patron}'.",
                pascal(campo)
            ),
        );
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn mensajes(e: &ValidationErrors, campo: &str) -> Vec<String> {
        e.field_errors()
            .get(campo)
            .map(|l| {
                l.iter()
                    .map(|x| x.message.clone().unwrap().to_string())
                    .collect()
            })
            .unwrap_or_default()
    }

    #[test]
    fn requerido_con_largo_corre_las_dos_reglas() {
        let corto = "The field Texto must be a string with a minimum length of 1 and a maximum length of 5.";
        let falta = "The Texto field is required.";
        for (valor, esperado) in [
            (None, vec![falta]),
            (Some(""), vec![falta, corto]),
            (Some("   "), vec![falta]),
            (Some("      "), vec![falta, corto]),
            (Some("hola"), vec![]),
            (Some("muy largo"), vec![corto]),
        ] {
            let mut e = ValidationErrors::new();
            requerido_con_largo(&mut e, "texto", valor, 1, 5);
            assert_eq!(mensajes(&e, "texto"), esperado, "{valor:?}");
        }
    }

    #[test]
    fn requerido_rechaza_vacios_y_espacios() {
        let mut e = ValidationErrors::new();
        assert!(!requerido(&mut e, "nombre_completo", "   "));
        assert_eq!(
            mensajes(&e, "nombre_completo"),
            ["The NombreCompleto field is required."]
        );
        assert!(requerido(&mut ValidationErrors::new(), "x", " a "));
    }

    #[test]
    fn largo_con_el_mensaje_de_aspnet() {
        let mut e = ValidationErrors::new();
        largo(&mut e, "password", "123", 6, 100);
        largo(&mut e, "username", "ñandú", 3, 40);
        assert_eq!(
            mensajes(&e, "password"),
            [
                "The field Password must be a string with a minimum length of 6 and a maximum length of 100."
            ]
        );
        assert!(mensajes(&e, "username").is_empty());
    }

    #[test]
    fn expresion_regular_con_el_mensaje_de_aspnet() {
        let mut e = ValidationErrors::new();
        expresion_regular(&mut e, "tema", "azul", "^(claro|oscuro)$", false);
        expresion_regular(&mut e, "otro", "", "^(claro|oscuro)$", false);
        assert_eq!(
            mensajes(&e, "tema"),
            ["The field Tema must match the regular expression '^(claro|oscuro)$'."]
        );
        assert!(mensajes(&e, "otro").is_empty());
    }

    #[test]
    fn largo_maximo_y_rango_con_el_mensaje_de_aspnet() {
        let mut e = ValidationErrors::new();
        largo_maximo(&mut e, "descripcion", &"x".repeat(301), 300);
        largo_maximo(&mut e, "otro", &"x".repeat(300), 300);
        rango(&mut e, "xp", 0, 1, 1_000_000);
        rango(&mut e, "bien", 1_000_000, 1, 1_000_000);
        assert_eq!(
            mensajes(&e, "descripcion"),
            ["The field Descripcion must be a string with a maximum length of 300."]
        );
        assert_eq!(
            mensajes(&e, "xp"),
            ["The field Xp must be between 1 and 1000000."]
        );
        assert!(mensajes(&e, "otro").is_empty() && mensajes(&e, "bien").is_empty());
    }
}
