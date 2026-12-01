namespace ReSi.Api.Services;

/// <summary>
/// Guarda archivos subidos (fotos de residuos, imágenes de grupo) en disco de forma segura:
/// - El tipo se decide por la FIRMA del archivo (primeros bytes), no por el nombre que manda el cliente.
/// - El nombre en disco es un GUID: no se puede elegir la ruta ni pisar archivos (path traversal).
/// - Tamaño máximo configurable.
/// </summary>
public class ArchivoService(AppConfig cfg)
{
    public const long MaxBytes = 8 * 1024 * 1024;

    /// <summary>Detecta JPEG, PNG o WebP por su firma. Devuelve la extensión o null si no es una imagen permitida.</summary>
    public static string? DetectarExtension(ReadOnlySpan<byte> cabecera)
    {
        if (cabecera.Length >= 3 && cabecera[0] == 0xFF && cabecera[1] == 0xD8 && cabecera[2] == 0xFF) return ".jpg";
        if (cabecera.Length >= 8 && cabecera[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A })) return ".png";
        if (cabecera.Length >= 12 && cabecera[..4].SequenceEqual("RIFF"u8) && cabecera[8..12].SequenceEqual("WEBP"u8)) return ".webp";
        return null;
    }

    public async Task<string> GuardarAsync(IFormFile archivo, string carpeta)
    {
        if (archivo is null || archivo.Length == 0) throw new InvalidOperationException("No llegó ninguna imagen");
        if (archivo.Length > MaxBytes) throw new InvalidOperationException("La imagen supera los 8 MB");

        var cabecera = new byte[12];
        await using (var lectura = archivo.OpenReadStream())
        {
            var leidos = await lectura.ReadAtLeastAsync(cabecera, cabecera.Length, throwOnEndOfStream: false);
            Array.Resize(ref cabecera, leidos);
        }
        var ext = DetectarExtension(cabecera)
            ?? throw new InvalidOperationException("El archivo no es una imagen válida (JPG, PNG o WebP)");

        var dir = Path.Combine(cfg.UploadsPath, carpeta);
        Directory.CreateDirectory(dir);
        var nombre = $"{Guid.NewGuid():N}{ext}";
        await using var fs = File.Create(Path.Combine(dir, nombre));
        await archivo.CopyToAsync(fs);
        return $"/uploads/{carpeta}/{nombre}";
    }
}
