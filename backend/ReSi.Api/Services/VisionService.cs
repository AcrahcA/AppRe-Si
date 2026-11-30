using System.Net.Http.Headers;
using System.Text.Json;

namespace ReSi.Api.Services;

public record ResultadoVision(bool Valido, string? Material, double Confianza, string? Motivo);

public interface IVisionService
{
    Task<ResultadoVision> AnalizarAsync(Stream imagen, string nombreArchivo, CancellationToken ct = default);
}

public class HttpVisionService(HttpClient http, AppConfig cfg, ILogger<HttpVisionService> log) : IVisionService
{
    public async Task<ResultadoVision> AnalizarAsync(Stream imagen, string nombreArchivo, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(cfg.VisionApiUrl))
            return new ResultadoVision(false, null, 0, "Falta configurar VISION_API_URL en el servidor");

        try
        {
            if (imagen.CanSeek)
                imagen.Position = 0;

            var endpoint = cfg.VisionApiUrl.Trim();
            if (!string.IsNullOrWhiteSpace(cfg.VisionApiKey) && !endpoint.Contains("api_key=", StringComparison.OrdinalIgnoreCase))
            {
                var sep = endpoint.Contains('?') ? "&" : "?";
                endpoint = $"{endpoint}{sep}api_key={Uri.EscapeDataString(cfg.VisionApiKey.Trim())}";
            }

            if (!endpoint.Contains("confidence=", StringComparison.OrdinalIgnoreCase))
            {
                var sep = endpoint.Contains('?') ? "&" : "?";
                endpoint = $"{endpoint}{sep}confidence=10";
            }

            using var content = new MultipartFormDataContent();
            var fileContent = new StreamContent(imagen);
            var ext = Path.GetExtension(nombreArchivo).ToLowerInvariant();
            var contentType = ext == ".png" ? "image/png" : ext == ".webp" ? "image/webp" : "image/jpeg";
            fileContent.Headers.ContentType = new MediaTypeHeaderValue(contentType);

            var fileName = string.IsNullOrWhiteSpace(nombreArchivo) ? "foto.jpg" : nombreArchivo;
            content.Add(fileContent, "file", fileName);

            using var req = new HttpRequestMessage(HttpMethod.Post, endpoint);
            req.Content = content;

            using var res = await http.SendAsync(req, ct);
            var body = await res.Content.ReadAsStringAsync(ct);

            if (!res.IsSuccessStatusCode)
            {
                log.LogError("Roboflow devolvió {Status}: {Body}", (int)res.StatusCode, body);
                return new ResultadoVision(false, null, 0, "No se pudo analizar la imagen con la IA");
            }

            log.LogInformation("Respuesta de Roboflow: {Body}", body);

            using var doc = JsonDocument.Parse(body);

            // Caso 1: Object Detection -> { "predictions": [ { "class": "...", "confidence": 0.9 } ] }
            if (doc.RootElement.TryGetProperty("predictions", out var preds) && preds.ValueKind == JsonValueKind.Array)
            {
                if (preds.GetArrayLength() == 0)
                    return new ResultadoVision(false, null, 0, "No se detectó ningún residuo válido en la foto");

                var mejor = preds.EnumerateArray()
                    .OrderByDescending(p => p.TryGetProperty("confidence", out var c) ? c.GetDouble() : 0)
                    .First();

                var clase = mejor.TryGetProperty("class", out var cl) ? (cl.GetString() ?? "Plástico") : "Plástico";
                var confianza = mejor.TryGetProperty("confidence", out var cf) ? cf.GetDouble() : 0;

                return EvaluarPrediccion(clase, confianza);
            }

            // Caso 2: Classification -> { "top": "...", "confidence": 0.9 }
            if (doc.RootElement.TryGetProperty("top", out var topEl))
            {
                var clase = topEl.GetString() ?? "Plástico";
                var confianza = doc.RootElement.TryGetProperty("confidence", out var cf) ? cf.GetDouble() : 0;

                return EvaluarPrediccion(clase, confianza);
            }

            log.LogWarning("Respuesta JSON inesperada de Roboflow: {Body}", body);
            return new ResultadoVision(false, null, 0, "Respuesta inesperada del servicio de visión");
        }
        catch (Exception ex)
        {
            log.LogError(ex, "Error consultando el servicio de visión");
            return new ResultadoVision(false, null, 0, "No se pudo analizar la imagen, intentá de nuevo");
        }
    }

    private static ResultadoVision EvaluarPrediccion(string clase, double confianza)
    {
        var lower = clase.ToLowerInvariant();
        if (lower.Contains("trash") || lower.Contains("garbage") || lower.Contains("basura") || lower.Contains("no_reciclable"))
            return new ResultadoVision(false, clase, confianza, "El residuo detectado no es reciclable");

        if (confianza < 0.25)
            return new ResultadoVision(false, clase, confianza, "Imagen poco clara, acercá más el residuo");

        var material = lower.Contains("plastic") || lower.Contains("pet") || lower.Contains("bottle") || lower.Contains("plastico")
            ? "Plástico PET"
            : clase;

        return new ResultadoVision(true, material, confianza, null);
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