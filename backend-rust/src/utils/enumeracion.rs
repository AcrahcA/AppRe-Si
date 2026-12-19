//! Enums que llegan en el JSON del pedido, leídos como los lee la API de C# (System.Text.Json con
//! `JsonStringEnumConverter`):
//! - un número: el valor del enum (en C# también se aceptan números que no son de ningún nombre; acá se
//!   rechazan, ver el README);
//! - un texto: como `Enum.TryParse(texto, ignoreCase: true)`: sin espacios alrededor, el nombre sin
//!   importar mayúsculas, un número escrito como texto ("1", "+1") o varios nombres separados por comas,
//!   que se combinan con un "o" de bits ("Creador, Administrador" es 0 | 1 = Administrador).

use std::fmt;
use std::marker::PhantomData;

use serde::de::{self, Deserializer, Visitor};

/// Un enum de C# sin valores explícitos: el valor de cada nombre es su posición (0, 1, 2...).
pub trait EnumDotnet: Copy + 'static {
    /// Los valores en orden.
    const VALORES: &'static [Self];
    /// Para los mensajes de error de serde.
    const DESCRIPCION: &'static str;
    /// El nombre en C#.
    fn nombre(self) -> &'static str;
}

/// El número que da `Enum.TryParse(texto, ignoreCase: true)` con estos nombres, o `None` si no se puede
/// leer.
pub fn valor_de_texto<T: EnumDotnet>(texto: &str) -> Option<i64> {
    let texto = texto.trim();
    let primero = texto.chars().next()?;
    if primero.is_ascii_digit() || primero == '+' || primero == '-' {
        // los enums de C# son `int`
        return texto.parse::<i32>().ok().map(i64::from);
    }
    // nombres separados por comas (cada uno sin espacios alrededor); uno vacío no vale
    texto.split(',').try_fold(0i64, |total, parte| {
        let parte = parte.trim();
        let i = T::VALORES
            .iter()
            .position(|v| v.nombre().eq_ignore_ascii_case(parte))?;
        Some(total | i64::try_from(i).ok()?)
    })
}

/// El valor del enum con ese número, si es uno de sus nombres.
pub fn definido<T: EnumDotnet>(valor: i64) -> Option<T> {
    usize::try_from(valor)
        .ok()
        .and_then(|i| T::VALORES.get(i).copied())
}

/// `Deserialize` de un enum de C#: un número o un texto, con las reglas de arriba.
pub fn deserializar<'de, D: Deserializer<'de>, T: EnumDotnet>(d: D) -> Result<T, D::Error> {
    struct V<T>(PhantomData<T>);

    impl<T: EnumDotnet> V<T> {
        fn valor<E: de::Error>(valor: Option<i64>) -> Result<T, E> {
            valor
                .and_then(definido)
                .ok_or_else(|| E::custom(format!("se esperaba {}", T::DESCRIPCION)))
        }
    }

    impl<T: EnumDotnet> Visitor<'_> for V<T> {
        type Value = T;

        fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
            f.write_str(T::DESCRIPCION)
        }

        fn visit_str<E: de::Error>(self, v: &str) -> Result<T, E> {
            Self::valor(valor_de_texto::<T>(v))
        }

        fn visit_u64<E: de::Error>(self, v: u64) -> Result<T, E> {
            Self::valor(i64::try_from(v).ok())
        }

        fn visit_i64<E: de::Error>(self, v: i64) -> Result<T, E> {
            Self::valor(Some(v))
        }
    }

    d.deserialize_any(V(PhantomData))
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[derive(Debug, Clone, Copy, PartialEq)]
    enum Color {
        Rojo,
        Verde,
        Azul,
    }

    impl EnumDotnet for Color {
        const VALORES: &'static [Self] = &[Self::Rojo, Self::Verde, Self::Azul];
        const DESCRIPCION: &'static str = "un color";
        fn nombre(self) -> &'static str {
            match self {
                Self::Rojo => "Rojo",
                Self::Verde => "Verde",
                Self::Azul => "Azul",
            }
        }
    }

    impl<'de> serde::Deserialize<'de> for Color {
        fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
            deserializar(d)
        }
    }

    #[test]
    fn el_texto_se_lee_como_enum_tryparse() {
        for (texto, valor) in [
            ("Verde", Some(1)),
            ("verde", Some(1)),
            ("  AZUL ", Some(2)),
            ("1", Some(1)),
            (" 2 ", Some(2)),
            ("+1", Some(1)),
            ("-1", Some(-1)),
            ("5", Some(5)),
            ("Verde, Azul", Some(3)),
            ("Rojo,Verde", Some(1)),
            ("verde , verde", Some(1)),
            ("", None),
            ("   ", None),
            ("Violeta", None),
            ("Verde,", None),
            (",Verde", None),
            ("Verde,,Azul", None),
            ("1, Verde", None),
            ("1.5", None),
            ("99999999999", None),
        ] {
            assert_eq!(valor_de_texto::<Color>(texto), valor, "{texto:?}");
        }
    }

    #[test]
    fn solo_valen_los_valores_con_nombre() {
        let leer = |v: serde_json::Value| serde_json::from_value::<Color>(v).ok();
        assert_eq!(leer(serde_json::json!(0)), Some(Color::Rojo));
        assert_eq!(leer(serde_json::json!(2)), Some(Color::Azul));
        assert_eq!(leer(serde_json::json!("Rojo, Verde")), Some(Color::Verde));
        assert_eq!(leer(serde_json::json!(" 1 ")), Some(Color::Verde));
        // en C# estos se aceptan y quedan como números sin nombre
        assert_eq!(leer(serde_json::json!(3)), None);
        assert_eq!(leer(serde_json::json!(-1)), None);
        assert_eq!(leer(serde_json::json!("Verde, Azul")), None);
        assert_eq!(leer(serde_json::json!(1.0)), None);
        assert_eq!(leer(serde_json::json!(null)), None);
        assert_eq!(leer(serde_json::json!(true)), None);
    }
}
