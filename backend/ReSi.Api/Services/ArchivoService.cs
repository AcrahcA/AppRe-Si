namespace ReSi.Api.Services;

/// <summary>Guarda archivos subidos (fotos de residuos, imágenes de grupo) en disco.</summary>
public class ArchivoService(AppConfig cfg)
{
    static readonly string[] Permitidas = [".jpg", ".jpeg", ".png", ".webp"];
    public const long MaxBytes = 8 * 1024 * 1024;

    public async Task<string> GuardarAsync(IFormFile archivo, string carpeta)
    {
        var ext = Path.GetExtension(archivo.FileName).ToLowerInvariant();
        if (string.IsNullOrEmpty(ext)) ext = ".jpg";
        if (!Permitidas.Contains(ext)) throw new InvalidOperationException("Formato de imagen no permitido");
        if (archivo.Length > MaxBytes) throw new InvalidOperationException("La imagen supera los 8 MB");

        var dir = Path.Combine(cfg.UploadsPath, carpeta);
        Directory.CreateDirectory(dir);
        var nombre = $"{Guid.NewGuid():N}{ext}";
        await using var fs = File.Create(Path.Combine(dir, nombre));
        await archivo.CopyToAsync(fs);
        return $"/uploads/{carpeta}/{nombre}";
    }
}
