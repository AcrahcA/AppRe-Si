namespace ReSi.Api.Services.Vision;

/// <summary>Validador simulado para desarrollo (se usa cuando VISION_API_URL está vacío).</summary>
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
