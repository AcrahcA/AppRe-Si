namespace ReSi.Api.Services.Vision;

/// <summary>Resultado normalizado de cualquier proveedor de visión (Roboflow o simulado).</summary>
public record ResultadoVision(bool Valido, string? Material, double Confianza, string? Motivo);

public interface IVisionService
{
    Task<ResultadoVision> AnalizarAsync(Stream imagen, string nombreArchivo, CancellationToken ct = default);
}
