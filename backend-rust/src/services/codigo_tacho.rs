//! Códigos leídos de un tacho (`CodigoTacho.cs`). Los lectores NFC devuelven el ID del chip como
//! "04:A2:3B..." o "04a23b..." según el celular, y los textos NDEF pueden traer espacios o saltos de
//! línea: para compararlos se quitan espacios, ':' y '-', y se pasan a mayúsculas.

pub fn normalizar(codigo: &str) -> String {
    codigo
        .chars()
        .filter(|c| !c.is_whitespace() && !matches!(c, ':' | '-'))
        .map(mayuscula_invariante)
        .collect()
}

/// Como `ToUpperInvariant` de .NET, letra por letra: si la mayúscula ocupa más de una letra (la "ß"),
/// queda como estaba.
fn mayuscula_invariante(c: char) -> char {
    let mut mayuscula = c.to_uppercase();
    match (mayuscula.next(), mayuscula.next()) {
        (Some(m), None) => m,
        _ => c,
    }
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn quita_separadores_y_pasa_a_mayusculas() {
        assert_eq!(normalizar("04:a2:3b"), "04A23B");
        assert_eq!(normalizar(" resi-tacho-01\n"), "RESITACHO01");
        assert_eq!(normalizar("\t \u{a0}"), "");
        assert_eq!(normalizar("straße"), "STRAßE");
    }
}
