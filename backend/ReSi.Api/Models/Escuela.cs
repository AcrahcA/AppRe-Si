namespace ReSi.Api.Models;

public class Escuela
{
    public int Id { get; set; }
    public string Nombre { get; set; } = "";
    public string Direccion { get; set; } = "";
    public bool Activa { get; set; } = true;
    public DateTime CreadaEn { get; set; } = DateTime.UtcNow;

    public List<Curso> Cursos { get; set; } = new();
    public List<Recreo> Recreos { get; set; } = new();
    public List<Tacho> Tachos { get; set; } = new();
}

public class Curso
{
    public int Id { get; set; }
    public int EscuelaId { get; set; }
    public Escuela? Escuela { get; set; }
    /// <summary>Nombre institucional, ej: "5° 1°".</summary>
    public string Nombre { get; set; } = "";
}

/// <summary>Ventana horaria de recreo de una escuela (hora local del servidor).</summary>
public class Recreo
{
    public int Id { get; set; }
    public int EscuelaId { get; set; }
    public Escuela? Escuela { get; set; }
    public string Nombre { get; set; } = "Recreo";
    public Turno Turno { get; set; }
    public ModalidadRecreo Modalidad { get; set; } = ModalidadRecreo.Normal;
    public TimeOnly HoraInicio { get; set; }
    public TimeOnly HoraFin { get; set; }
    /// <summary>Días habilitados (0 = domingo ... 6 = sábado). Por defecto lunes a viernes.</summary>
    public int[] DiasSemana { get; set; } = { 1, 2, 3, 4, 5 };
    public bool Activo { get; set; } = true;
}

/// <summary>Tacho físico con validación presencial NFC / QR.</summary>
public class Tacho
{
    public int Id { get; set; }
    public int EscuelaId { get; set; }
    public Escuela? Escuela { get; set; }
    public string Ubicacion { get; set; } = "";
    public string NfcToken { get; set; } = "";
    public string QrCodigo { get; set; } = "";
    public bool Activo { get; set; } = true;
}
