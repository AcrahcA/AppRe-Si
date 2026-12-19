//! Textos como los trata .NET en la API de C#: el orden de `string.CompareTo` y `ToLowerInvariant`.

use std::cmp::Ordering;
use std::sync::LazyLock;

use icu_collator::options::CollatorOptions;
use icu_collator::{Collator, CollatorBorrowed};

/// Comparación de textos de .NET (`string.CompareTo`, cultura invariante con ICU, la que tiene la API de
/// C# en el servidor): sin distinguir mayúsculas ni acentos en el primer nivel ("ana" antes que "Beto",
/// "Ángel" junto a "Angel").
static COMPARADOR: LazyLock<CollatorBorrowed<'static>> = LazyLock::new(|| {
    Collator::try_new(Default::default(), CollatorOptions::default())
        .expect("los datos de comparación vienen compilados en el programa")
});

/// Orden de dos textos como `OrderBy` de LINQ en memoria (no el de la base).
pub fn comparar(a: &str, b: &str) -> Ordering {
    COMPARADOR.compare(a, b)
}

/// Como `ToLowerInvariant` de .NET, letra por letra: si la minúscula ocupa más de una letra (la "İ"),
/// queda como estaba (.NET no la cambia).
pub fn minusculas_invariante(texto: &str) -> String {
    texto
        .chars()
        .map(|c| {
            let mut minuscula = c.to_lowercase();
            match (minuscula.next(), minuscula.next()) {
                (Some(m), None) => m,
                _ => c,
            }
        })
        .collect()
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn compara_nombres_como_dotnet() {
        let c = comparar;
        assert_eq!(c("ana", "Beto"), Ordering::Less);
        assert_eq!(c("Ángel", "Beto"), Ordering::Less);
        assert_eq!(c("Angel", "Ángel"), Ordering::Less);
        assert_eq!(c("ana", "Ana"), Ordering::Less);
        assert_eq!(c("Ana María", "Ana Paula"), Ordering::Less);
        assert_eq!(c("zoe", "Zoe"), Ordering::Less);
        assert_eq!(c("Prueba ana", "Prueba ana"), Ordering::Equal);
    }

    #[test]
    fn minusculas_como_to_lower_invariant() {
        assert_eq!(minusculas_invariante("TomATE Ñandú"), "tomate ñandú");
        assert_eq!(minusculas_invariante("ΣΟΦΟΣ"), "σοφοσ"); // sin sigma final
        assert_eq!(minusculas_invariante("İSTANBUL"), "İstanbul");
    }
}
