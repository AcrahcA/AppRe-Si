namespace ReSi.Api.Services;

/// <summary>
/// Normaliza los códigos leídos de un tacho para compararlos sin errores de formato.
/// Los lectores NFC devuelven el ID del chip como "04:A2:3B..." o "04a23b..." según el celular,
/// y los textos NDEF pueden traer espacios o saltos de línea.
/// </summary>
public static class CodigoTacho
{
    public static string Normalizar(string? codigo) =>
        new string((codigo ?? "").Where(c => !char.IsWhiteSpace(c) && c is not (':' or '-')).ToArray()).ToUpperInvariant();
}
