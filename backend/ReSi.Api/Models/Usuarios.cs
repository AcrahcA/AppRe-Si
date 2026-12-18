namespace ReSi.Api.Models;

public class Administrador
{
    public int Id { get; set; }
    public string Username { get; set; } = "";
    public string PasswordHash { get; set; } = "";
    public string Nombre { get; set; } = "";
}

public class Estudiante
{
    public int Id { get; set; }
    public string NombreCompleto { get; set; } = "";
    public string Username { get; set; } = "";
    public string PasswordHash { get; set; } = "";

    public int EscuelaId { get; set; }
    public Escuela? Escuela { get; set; }
    public int CursoId { get; set; }
    public Curso? Curso { get; set; }
    public Turno Turno { get; set; }

    /// <summary>Banco de XP disponible para invertir en avatares.</summary>
    public int XpBanco { get; set; }
    public int TotalReciclajes { get; set; }

    public int RachaActual { get; set; }
    public int RachaMaxima { get; set; }
    public DateOnly? UltimoDiaRacha { get; set; }
    public int VidasRacha { get; set; }

    /// <summary>Avatar elegido al registrarse (permanente).</summary>
    public int AvatarBaseId { get; set; }
    public Avatar? AvatarBase { get; set; }
    /// <summary>Avatar de la colección mostrado en el inicio.</summary>
    public int? AvatarActivoId { get; set; }

    public string? ExpoPushToken { get; set; }

    /// <summary>Tema visual elegido por el alumno ("claro", "oscuro" o "sistema"); null = todavía no eligió.</summary>
    public string? TemaPreferido { get; set; }
    public bool Activo { get; set; } = true;
    public DateTime CreadoEn { get; set; } = DateTime.UtcNow;

    public List<EstudianteAvatar> Avatares { get; set; } = new();
}
