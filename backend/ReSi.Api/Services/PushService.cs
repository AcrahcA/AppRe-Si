using System.Net.Http.Headers;

namespace ReSi.Api.Services;

/// <summary>Envía notificaciones push mediante el servicio de Expo.</summary>
public class PushService(HttpClient http, AppConfig cfg, ILogger<PushService> log)
{
    const string Url = "https://exp.host/--/api/v2/push/send";

    public async Task EnviarAsync(IEnumerable<string> tokens, string titulo, string cuerpo, object? data = null)
    {
        var mensajes = tokens
            .Where(t => t.StartsWith("ExponentPushToken") || t.StartsWith("ExpoPushToken"))
            .Select(t => new { to = t, title = titulo, body = cuerpo, sound = "default", data })
            .ToList();
        if (mensajes.Count == 0) return;

        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, Url) { Content = JsonContent.Create(mensajes) };
            if (!string.IsNullOrEmpty(cfg.ExpoAccessToken))
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", cfg.ExpoAccessToken);
            using var res = await http.SendAsync(req);
            if (!res.IsSuccessStatusCode)
                log.LogWarning("Expo push respondió {Status}", res.StatusCode);
        }
        catch (Exception ex)
        {
            log.LogWarning(ex, "No se pudo enviar la notificación push");
        }
    }
}
