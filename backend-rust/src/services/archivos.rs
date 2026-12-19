//! Archivos subidos (fotos de residuos), guardados en disco de forma segura (`ArchivoService.cs`):
//! - el tipo se decide por la firma del archivo (sus primeros bytes), no por el nombre que manda el cliente;
//! - el nombre en disco es aleatorio: no se puede elegir la ruta ni pisar archivos;
//! - tamaño máximo de 8 MB.

use std::path::Path;

use uuid::Uuid;

/// Tamaño máximo de una imagen.
pub const MAX_BYTES: usize = 8 * 1024 * 1024;

/// Por qué no se guardó un archivo.
#[derive(Debug)]
pub enum ErrorArchivo {
    /// El archivo no sirve; el mensaje es para el alumno.
    Invalido(&'static str),
    /// Falló el disco.
    Disco(std::io::Error),
}

/// Detecta JPEG, PNG o WebP por su firma. Devuelve la extensión, o `None` si no es una imagen permitida.
pub fn detectar_extension(cabecera: &[u8]) -> Option<&'static str> {
    const PNG: [u8; 8] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
    if cabecera.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some(".jpg")
    } else if cabecera.starts_with(&PNG) {
        Some(".png")
    } else if cabecera.len() >= 12 && cabecera.starts_with(b"RIFF") && &cabecera[8..12] == b"WEBP" {
        Some(".webp")
    } else {
        None
    }
}

/// Guarda la imagen en `uploads/carpeta` con un nombre aleatorio y devuelve su ruta pública
/// (`/uploads/carpeta/nombre`).
pub async fn guardar(
    uploads: &Path,
    contenido: &[u8],
    carpeta: &str,
) -> Result<String, ErrorArchivo> {
    if contenido.is_empty() {
        return Err(ErrorArchivo::Invalido("No llegó ninguna imagen"));
    }
    if contenido.len() > MAX_BYTES {
        return Err(ErrorArchivo::Invalido("La imagen supera los 8 MB"));
    }
    let extension = detectar_extension(contenido).ok_or(ErrorArchivo::Invalido(
        "El archivo no es una imagen válida (JPG, PNG o WebP)",
    ))?;

    let directorio = uploads.join(carpeta);
    tokio::fs::create_dir_all(&directorio)
        .await
        .map_err(ErrorArchivo::Disco)?;
    let nombre = format!("{}{extension}", Uuid::new_v4().simple());
    tokio::fs::write(directorio.join(&nombre), contenido)
        .await
        .map_err(ErrorArchivo::Disco)?;
    Ok(format!("/uploads/{carpeta}/{nombre}"))
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn reconoce_las_firmas_de_jpeg_png_y_webp() {
        assert_eq!(detectar_extension(&[0xFF, 0xD8, 0xFF, 0xE0]), Some(".jpg"));
        assert_eq!(
            detectar_extension(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, 0]),
            Some(".png")
        );
        assert_eq!(detectar_extension(b"RIFF\0\0\0\0WEBPVP8 "), Some(".webp"));
        assert_eq!(detectar_extension(b"RIFF\0\0\0\0WAVE"), None);
        assert_eq!(detectar_extension(b"GIF89a"), None);
        assert_eq!(detectar_extension(&[0xFF, 0xD8]), None);
    }

    #[tokio::test]
    async fn guarda_con_nombre_aleatorio_y_rechaza_lo_que_no_es_imagen() {
        let carpeta =
            std::env::temp_dir().join(format!("resi-archivos-{}", Uuid::new_v4().simple()));
        let jpeg = [0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3];
        let ruta = guardar(&carpeta, &jpeg, "entregas").await.unwrap();
        let nombre = ruta.strip_prefix("/uploads/entregas/").unwrap();
        assert_eq!(nombre.len(), 32 + ".jpg".len());
        assert!(nombre.ends_with(".jpg"));
        assert_eq!(
            std::fs::read(carpeta.join("entregas").join(nombre)).unwrap(),
            jpeg
        );

        let error = |r: Result<String, ErrorArchivo>| match r {
            Err(ErrorArchivo::Invalido(m)) => m,
            otro => panic!("se esperaba un archivo inválido: {otro:?}"),
        };
        assert_eq!(
            error(guardar(&carpeta, b"", "entregas").await),
            "No llegó ninguna imagen"
        );
        assert_eq!(
            error(guardar(&carpeta, b"hola", "entregas").await),
            "El archivo no es una imagen válida (JPG, PNG o WebP)"
        );
        let grande = vec![0xFF; MAX_BYTES + 1];
        assert_eq!(
            error(guardar(&carpeta, &grande, "entregas").await),
            "La imagen supera los 8 MB"
        );
        std::fs::remove_dir_all(carpeta).ok();
    }
}
