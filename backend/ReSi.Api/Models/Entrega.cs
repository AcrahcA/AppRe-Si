namespace ReSi.Api.Models;

/// <summary>Cada intento de reciclaje de un estudiante. Nunca se borra (auditoría).</summary>
public class Entrega
{
    public int Id { get; set; }
    public int EstudianteId { get; set; }
    public Estudiante? Estudiante { get; set; }
    public int EscuelaId { get; set; }
    public int? RecreoId { get; set; }

    public DateTime FechaHora { get; set; } = DateTime.UtcNow;
    public string? FotoPath { get; set; }
    public EstadoEntrega Estado { get; set; } = EstadoEntrega.EnAnalisis;

    public string? MaterialDetectado { get; set; }
    public double? ConfianzaIA { get; set; }
    public string? MotivoRechazo { get; set; }

    public int? TachoId { get; set; }
    public Tacho? Tacho { get; set; }
    public MetodoValidacion? MetodoValidacion { get; set; }
    public DateTime? FechaCanje { get; set; }
    public DateTime? ExpiraEn { get; set; }
    public int XpOtorgada { get; set; }
}
