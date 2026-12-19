//! Lectura del JSON de los pedidos con las opciones "Web" de System.Text.Json, que son las que usa MVC
//! en la API de C#:
//! - los nombres de las propiedades no distinguen mayúsculas (`{"Codigo": "x"}` llena `codigo`); si una
//!   propiedad viene repetida, vale la última;
//! - un número también puede venir como texto (`{"xp": "10"}`), sin espacios: signo opcional y dígitos
//!   (`JsonNumberHandling.AllowReadingFromString`).
//!
//! Se implementa como un `Deserializer` sobre el `serde_json::Value` ya leído, así sirve para cualquier
//! DTO con `#[derive(Deserialize)]` (los nombres que espera cada estructura los da serde).

use serde::de::value::StringDeserializer;
use serde::de::{
    self, DeserializeOwned, DeserializeSeed, Deserializer, IntoDeserializer, MapAccess, SeqAccess,
    Visitor,
};
use serde_json::{Map, Value};

type Error = serde_json::Error;

/// Lee `T` desde el JSON del pedido con las reglas de ASP.NET.
pub fn leer<T: DeserializeOwned>(valor: Value) -> Result<T, Error> {
    T::deserialize(Web(valor))
}

struct Web(Value);

/// Entero escrito como texto: signo opcional y dígitos, nada más (como `Utf8Parser` en .NET).
fn entero_de_texto(texto: &str) -> Option<i128> {
    let digitos = texto.strip_prefix(['+', '-']).unwrap_or(texto);
    if digitos.is_empty() || !digitos.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    texto.strip_prefix('+').unwrap_or(texto).parse().ok()
}

/// Número con decimales escrito como texto (sin espacios, ni `NaN` ni `Infinity`).
fn decimal_de_texto(texto: &str) -> Option<f64> {
    let valido = !texto.is_empty()
        && texto
            .bytes()
            .all(|b| b.is_ascii_digit() || matches!(b, b'+' | b'-' | b'.' | b'e' | b'E'));
    valido.then(|| texto.parse().ok()).flatten()
}

macro_rules! entero_o_texto {
    ($($metodo:ident),*) => {$(
        fn $metodo<V: Visitor<'de>>(self, visitante: V) -> Result<V::Value, Error> {
            match self.0 {
                Value::String(texto) => match entero_de_texto(&texto) {
                    Some(n) => {
                        // `visit_i128` no lo implementan todos los visitantes: se usa el que alcanza.
                        if let Ok(n) = i64::try_from(n) {
                            visitante.visit_i64(n)
                        } else if let Ok(n) = u64::try_from(n) {
                            visitante.visit_u64(n)
                        } else {
                            Err(de::Error::custom("número fuera de rango"))
                        }
                    }
                    None => Err(de::Error::invalid_value(de::Unexpected::Str(&texto), &visitante)),
                },
                otro => otro.$metodo(visitante),
            }
        }
    )*};
}

macro_rules! decimal_o_texto {
    ($($metodo:ident),*) => {$(
        fn $metodo<V: Visitor<'de>>(self, visitante: V) -> Result<V::Value, Error> {
            match self.0 {
                Value::String(texto) => match decimal_de_texto(&texto) {
                    Some(n) => visitante.visit_f64(n),
                    None => Err(de::Error::invalid_value(de::Unexpected::Str(&texto), &visitante)),
                },
                otro => otro.$metodo(visitante),
            }
        }
    )*};
}

macro_rules! delegar {
    ($($metodo:ident),*) => {$(
        fn $metodo<V: Visitor<'de>>(self, visitante: V) -> Result<V::Value, Error> {
            self.0.$metodo(visitante)
        }
    )*};
}

impl<'de> Deserializer<'de> for Web {
    type Error = Error;

    fn deserialize_any<V: Visitor<'de>>(self, visitante: V) -> Result<V::Value, Error> {
        match self.0 {
            Value::Array(lista) => visitante.visit_seq(Secuencia(lista.into_iter())),
            Value::Object(mapa) => visitante.visit_map(Objeto::nuevo(mapa, &[])),
            otro => otro.deserialize_any(visitante),
        }
    }

    fn deserialize_option<V: Visitor<'de>>(self, visitante: V) -> Result<V::Value, Error> {
        match self.0 {
            Value::Null => visitante.visit_none(),
            otro => visitante.visit_some(Web(otro)),
        }
    }

    fn deserialize_struct<V: Visitor<'de>>(
        self,
        nombre: &'static str,
        campos: &'static [&'static str],
        visitante: V,
    ) -> Result<V::Value, Error> {
        match self.0 {
            Value::Object(mapa) => visitante.visit_map(Objeto::nuevo(mapa, campos)),
            otro => otro.deserialize_struct(nombre, campos, visitante),
        }
    }

    fn deserialize_map<V: Visitor<'de>>(self, visitante: V) -> Result<V::Value, Error> {
        match self.0 {
            Value::Object(mapa) => visitante.visit_map(Objeto::nuevo(mapa, &[])),
            otro => otro.deserialize_map(visitante),
        }
    }

    fn deserialize_seq<V: Visitor<'de>>(self, visitante: V) -> Result<V::Value, Error> {
        match self.0 {
            Value::Array(lista) => visitante.visit_seq(Secuencia(lista.into_iter())),
            otro => otro.deserialize_seq(visitante),
        }
    }

    fn deserialize_newtype_struct<V: Visitor<'de>>(
        self,
        _nombre: &'static str,
        visitante: V,
    ) -> Result<V::Value, Error> {
        visitante.visit_newtype_struct(self)
    }

    entero_o_texto!(
        deserialize_i8,
        deserialize_i16,
        deserialize_i32,
        deserialize_i64,
        deserialize_u8,
        deserialize_u16,
        deserialize_u32,
        deserialize_u64
    );
    decimal_o_texto!(deserialize_f32, deserialize_f64);
    delegar!(
        deserialize_bool,
        deserialize_char,
        deserialize_str,
        deserialize_string,
        deserialize_bytes,
        deserialize_byte_buf,
        deserialize_unit,
        deserialize_identifier,
        deserialize_ignored_any
    );

    fn deserialize_unit_struct<V: Visitor<'de>>(
        self,
        nombre: &'static str,
        visitante: V,
    ) -> Result<V::Value, Error> {
        self.0.deserialize_unit_struct(nombre, visitante)
    }

    fn deserialize_tuple<V: Visitor<'de>>(
        self,
        largo: usize,
        visitante: V,
    ) -> Result<V::Value, Error> {
        self.0.deserialize_tuple(largo, visitante)
    }

    fn deserialize_tuple_struct<V: Visitor<'de>>(
        self,
        nombre: &'static str,
        largo: usize,
        visitante: V,
    ) -> Result<V::Value, Error> {
        self.0.deserialize_tuple_struct(nombre, largo, visitante)
    }

    fn deserialize_enum<V: Visitor<'de>>(
        self,
        nombre: &'static str,
        variantes: &'static [&'static str],
        visitante: V,
    ) -> Result<V::Value, Error> {
        self.0.deserialize_enum(nombre, variantes, visitante)
    }
}

/// Las propiedades de un objeto, con el nombre cambiado por el del campo que coincide sin importar
/// mayúsculas. Si dos propiedades van al mismo campo, queda la última (como System.Text.Json).
struct Objeto {
    entradas: serde_json::map::IntoIter,
    valor: Option<Value>,
}

impl Objeto {
    fn nuevo(mapa: Map<String, Value>, campos: &'static [&'static str]) -> Self {
        let mut normalizado = Map::new();
        for (clave, valor) in mapa {
            let clave = campos
                .iter()
                .find(|campo| campo.eq_ignore_ascii_case(&clave))
                .map_or(clave, |campo| (*campo).to_string());
            normalizado.remove(&clave);
            normalizado.insert(clave, valor);
        }
        Self {
            entradas: normalizado.into_iter(),
            valor: None,
        }
    }
}

impl<'de> MapAccess<'de> for Objeto {
    type Error = Error;

    fn next_key_seed<K: DeserializeSeed<'de>>(
        &mut self,
        semilla: K,
    ) -> Result<Option<K::Value>, Error> {
        match self.entradas.next() {
            Some((clave, valor)) => {
                self.valor = Some(valor);
                let clave: StringDeserializer<Error> = clave.into_deserializer();
                semilla.deserialize(clave).map(Some)
            }
            None => Ok(None),
        }
    }

    fn next_value_seed<S: DeserializeSeed<'de>>(&mut self, semilla: S) -> Result<S::Value, Error> {
        let valor = self
            .valor
            .take()
            .ok_or_else(|| de::Error::custom("falta el valor de la propiedad"))?;
        semilla.deserialize(Web(valor))
    }

    fn size_hint(&self) -> Option<usize> {
        Some(self.entradas.len())
    }
}

struct Secuencia(std::vec::IntoIter<Value>);

impl<'de> SeqAccess<'de> for Secuencia {
    type Error = Error;

    fn next_element_seed<S: DeserializeSeed<'de>>(
        &mut self,
        semilla: S,
    ) -> Result<Option<S::Value>, Error> {
        self.0
            .next()
            .map(|v| semilla.deserialize(Web(v)))
            .transpose()
    }

    fn size_hint(&self) -> Option<usize> {
        Some(self.0.len())
    }
}

#[cfg(test)]
mod pruebas {
    use serde::Deserialize;
    use serde_json::json;

    use super::*;

    #[derive(Debug, Deserialize, PartialEq)]
    #[serde(rename_all = "camelCase")]
    struct Pedido {
        nombre_completo: String,
        #[serde(default)]
        xp: i32,
        #[serde(default)]
        descripcion: Option<String>,
        #[serde(default)]
        dias: Vec<i32>,
    }

    #[test]
    fn los_nombres_no_distinguen_mayusculas_y_vale_el_ultimo() {
        let p: Pedido = leer(json!({
            "NombreCompleto": "a",
            "NOMBRECOMPLETO": "b",
            "XP": 3,
            "otra": true
        }))
        .unwrap();
        assert_eq!(p.nombre_completo, "b");
        assert_eq!(p.xp, 3);
        assert_eq!(p.descripcion, None);
    }

    #[test]
    fn los_numeros_pueden_venir_como_texto() {
        let p: Pedido =
            leer(json!({"nombreCompleto": "a", "xp": "-12", "dias": ["1", 2]})).unwrap();
        assert_eq!(p.xp, -12);
        assert_eq!(p.dias, [1, 2]);
        assert_eq!(
            leer::<Pedido>(json!({"nombreCompleto": "a", "xp": "+7"}))
                .unwrap()
                .xp,
            7
        );
        for malo in [" 1", "1 ", "1.5", "", "0x10", "1e2", "99999999999"] {
            assert!(
                leer::<Pedido>(json!({"nombreCompleto": "a", "xp": malo})).is_err(),
                "{malo:?}"
            );
        }
        // un texto no es un booleano ni un texto es un número al revés
        assert!(leer::<Pedido>(json!({"nombreCompleto": 5})).is_err());
    }

    #[test]
    fn null_en_un_opcional_y_tipos_equivocados() {
        let p: Pedido = leer(json!({"nombreCompleto": "a", "descripcion": null})).unwrap();
        assert_eq!(p.descripcion, None);
        assert!(leer::<Pedido>(json!([1, 2])).is_err());
        assert!(leer::<Pedido>(json!({"nombreCompleto": "a", "descripcion": 3})).is_err());
    }

    #[test]
    fn decimales_como_texto() {
        assert_eq!(decimal_de_texto("0.5"), Some(0.5));
        assert_eq!(decimal_de_texto("NaN"), None);
        assert_eq!(decimal_de_texto(" 1"), None);
    }
}
