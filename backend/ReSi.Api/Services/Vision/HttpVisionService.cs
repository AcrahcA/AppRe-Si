using System.Net.Http.Headers;
using ReSi.Api.Services;

namespace ReSi.Api.Services.Vision;

/// <summary>
/// Cliente del modelo YOLO ya entrenado, consumido por API key.
/// - Roboflow (serverless/detect): VISION_API_URL = https://serverless.roboflow.com/&lt;modelo&gt;/&lt;versión&gt;
///   y VISION_API_KEY = clave de Roboflow (se envía como ?api_key=...).
/// - Servicio YOLO local (carpeta vision-yolo): VISION_API_URL = http://localhost:8000/detectar
/// La imagen se envía como multipart en el campo "file".
/// </summary>
public class HttpVisionService(HttpClient http, AppConfig cfg, ILogger<HttpVisionService> log) : IVisionService
{
    public async Task<ResultadoVision> AnalizarAsync(Stream imagen, string nombreArchivo, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(cfg.VisionApiUrl))
            return new ResultadoVision(false, null, 0, "Falta configurar VISION_API_URL en el servidor");

        try
        {
            if (imagen.CanSeek) imagen.Position = 0;

            using var content = new MultipartFormDataContent();
            var archivo = new StreamContent(imagen);
            archivo.Headers.ContentType = new MediaTypeHeaderValue(TipoMime(nombreArchivo));
            content.Add(archivo, "file", string.IsNullOrWhiteSpace(nombreArchivo) ? "foto.jpg" : nombreArchivo);

            using var req = new HttpRequestMessage(HttpMethod.Post, ConstruirEndpoint()) { Content = content };
            using var res = await http.SendAsync(req, ct);
            var body = await res.Content.ReadAsStringAsync(ct);

            if (!res.IsSuccessStatusCode)
            {
                // No se loguea la URL completa para no exponer la API key
                log.LogError("El servicio de visión devolvió {Status}: {Body}", (int)res.StatusCode, Recortar(body));
                return new ResultadoVision(false, null, 0, "No se pudo analizar la imagen con la IA");
            }

            log.LogDebug("Respuesta del servicio de visión: {Body}", Recortar(body));
            var resultado = RespuestaVisionParser.Interpretar(body);
            if (resultado is null)
            {
                log.LogWarning("Respuesta inesperada del servicio de visión: {Body}", Recortar(body));
                return new ResultadoVision(false, null, 0, "Respuesta inesperada del servicio de visión");
            }
            return resultado;
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            log.LogError("El servicio de visión no respondió a tiempo");
            return new ResultadoVision(false, null, 0, "La IA tardó demasiado, intentá de nuevo");
        }
        catch (Exception ex)
        {
            log.LogError(ex, "Error consultando el servicio de visión");
            return new ResultadoVision(false, null, 0, "No se pudo analizar la imagen, intentá de nuevo");
        }
    }

    string ConstruirEndpoint()
    {
        var endpoint = cfg.VisionApiUrl!.Trim();
        if (!string.IsNullOrWhiteSpace(cfg.VisionApiKey) && !endpoint.Contains("api_key=", StringComparison.OrdinalIgnoreCase))
            endpoint = Agregar(endpoint, $"api_key={Uri.EscapeDataString(cfg.VisionApiKey.Trim())}");
        // Roboflow filtra predicciones por debajo de este porcentaje; el umbral final lo aplica el parser
        if (!endpoint.Contains("confidence=", StringComparison.OrdinalIgnoreCase))
            endpoint = Agregar(endpoint, "confidence=10");
        return endpoint;
    }

    static string Agregar(string url, string parametro) => url + (url.Contains('?') ? "&" : "?") + parametro;

    static string TipoMime(string nombre) => Path.GetExtension(nombre).ToLowerInvariant() switch
    {
        ".png" => "image/png",
        ".webp" => "image/webp",
        _ => "image/jpeg",
    };

    static string Recortar(string s) => s.Length > 500 ? s[..500] + "…" : s;
}
