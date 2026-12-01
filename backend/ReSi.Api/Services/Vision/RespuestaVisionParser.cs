using System.Text.Json;

namespace ReSi.Api.Services.Vision;

/// <summary>
/// Interpreta las respuestas JSON de los modelos YOLO soportados:
/// 1. Roboflow (detección):      { "predictions": [ { "class": "...", "confidence": 0.9 } ] }
/// 2. Roboflow (clasificación):  { "top": "...", "confidence": 0.9 }
/// 3. Servicio YOLO local (vision-yolo/main.py): { "valido": true, "material": "...", "confianza": 0.9, "motivo": null }
/// </summary>
public static class RespuestaVisionParser
{
    /// <summary>Confianza mínima (0..1) para aceptar un residuo.</summary>
    public const double ConfianzaMinima = 0.25;

    static readonly string[] NoReciclables = ["trash", "garbage", "basura", "no_reciclable", "organico", "organic"];

    public static ResultadoVision? Interpretar(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var raiz = doc.RootElement;

        // 3) Formato propio del servicio YOLO local
        if (raiz.TryGetProperty("valido", out var valido) && valido.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            return new ResultadoVision(
                valido.GetBoolean(),
                Texto(raiz, "material"),
                Numero(raiz, "confianza"),
                Texto(raiz, "motivo"));
        }

        // 1) Detección de objetos
        if (raiz.TryGetProperty("predictions", out var preds) && preds.ValueKind == JsonValueKind.Array)
        {
            if (preds.GetArrayLength() == 0)
                return new ResultadoVision(false, null, 0, "No se detectó ningún residuo válido en la foto");

            var mejor = preds.EnumerateArray().OrderByDescending(p => Numero(p, "confidence")).First();
            return Evaluar(Texto(mejor, "class") ?? "Plástico", Numero(mejor, "confidence"));
        }

        // 2) Clasificación
        if (raiz.TryGetProperty("top", out var top) && top.ValueKind == JsonValueKind.String)
            return Evaluar(top.GetString() ?? "Plástico", Numero(raiz, "confidence"));

        return null;
    }

    /// <summary>Decide si la clase detectada es un residuo seco válido y la traduce a un material legible.</summary>
    public static ResultadoVision Evaluar(string clase, double confianza)
    {
        var c = clase.ToLowerInvariant();
        if (NoReciclables.Any(c.Contains))
            return new ResultadoVision(false, clase, confianza, "El residuo detectado no es reciclable");

        if (confianza < ConfianzaMinima)
            return new ResultadoVision(false, clase, confianza, "Imagen poco clara, acercá más el residuo");

        return new ResultadoVision(true, Material(c, clase), confianza, null);
    }

    static string Material(string c, string original) => c switch
    {
        _ when c.Contains("plastic") || c.Contains("plastico") || c.Contains("pet") || c.Contains("bottle") || c.Contains("botella") => "Plástico PET",
        _ when c.Contains("can") || c.Contains("lata") || c.Contains("alumin") || c.Contains("metal") => "Lata de aluminio",
        _ when c.Contains("cardboard") || c.Contains("carton") => "Cartón",
        _ when c.Contains("paper") || c.Contains("papel") => "Papel",
        _ when c.Contains("glass") || c.Contains("vidrio") => "Vidrio",
        _ => original,
    };

    static string? Texto(JsonElement e, string prop) =>
        e.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    static double Numero(JsonElement e, string prop) =>
        e.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetDouble() : 0;
}
