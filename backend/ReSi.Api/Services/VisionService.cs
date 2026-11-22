using System.Net.Http.Headers;
using System.Text.Json;

namespace ReSi.Api.Services;

public record ResultadoVision(bool Valido, string? Material, double Confianza, string? Motivo);

public interface IVisionService
{
    Task<ResultadoVision> AnalizarAsync(Stream imagen, string nombreArchivo, CancellationToken ct = default);
}

/// <summary>
/// Cliente del servicio externo de Visión Artificial.
/// Contrato esperado: POST multipart (campo "imagen") a VISION_API_URL con "Authorization: Bearer VISION_API_KEY".
/// Respuesta JSON: { "valido": true, "material": "Plástico PET", "confianza": 0.93, "motivo": null }
/// </summary>
public class HttpVisionService(HttpClient http, AppConfig cfg, ILogger<HttpVisionService> log) : IVisionService
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<ResultadoVision> AnalizarAsync(Stream imagen, string nombreArchivo, CancellationToken ct = default)
    {
        using var form = new MultipartFormDataContent();
        var contenido = new StreamContent(imagen);
        contenido.Headers.ContentType = new MediaTypeHeaderValue("image/jpeg");
        form.Add(contenido, "imagen", nombreArchivo);

        using var req = new HttpRequestMessage(HttpMethod.Post, cfg.VisionApiUrl) { Content = form };
        if (!string.IsNullOrEmpty(cfg.VisionApiKey))
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cfg.VisionApiKey);

        try
        {
            using var res = await http.SendAsync(req, ct);
            res.EnsureSuccessStatusCode();
            var r = await res.Content.ReadFromJsonAsync<ResultadoVision>(Json, ct);
            return r ?? new ResultadoVision(false, null, 0, "Respuesta vacía del servicio de IA");
        }
        catch (Exception ex)
        {
            log.LogError(ex, "Error consultando el servicio de visión");
            return new ResultadoVision(false, null, 0, "No se pudo analizar la imagen, intentá de nuevo");
        }
    }
}

/// <summary>Validador simulado para desarrollo (cuando VISION_API_URL está vacío).</summary>
public class MockVisionService : IVisionService
{
    static readonly string[] Materiales = ["Plástico PET", "Cartón", "Papel", "Lata de aluminio", "Vidrio"];

    public async Task<ResultadoVision> AnalizarAsync(Stream imagen, string nombreArchivo, CancellationToken ct = default)
    {
        await Task.Delay(800, ct);
        if (imagen.CanSeek && imagen.Length < 5_000)
            return new ResultadoVision(false, null, 0.2, "La imagen es demasiado pequeña o poco clara");
        return new ResultadoVision(true, Materiales[Random.Shared.Next(Materiales.Length)], 0.9, null);
    }
}
