namespace ReSi.Api.Models;

/// <summary>Mascota ecológica evolutiva (Tomate, Hornero, Mariposa...).</summary>
public class Avatar
{
    public int Id { get; set; }
    public string Nombre { get; set; } = "";
    /// <summary>Clase visible en la tarjeta: Verdura, Insecto, Animal...</summary>
    public string Clase { get; set; } = "";
    public string Descripcion { get; set; } = "";
    /// <summary>Clave usada por la app para elegir las imágenes (tomate, hornero, mariposa).</summary>
    public string Clave { get; set; } = "";
    /// <summary>Nombre de cada una de las 4 etapas (ej: Semilla, Hoja, Flor, Fruto).</summary>
    public string[] NombresEtapas { get; set; } = new string[4];
    /// <summary>XP necesaria para desbloquearlo después del registro.</summary>
    public int CostoDesbloqueo { get; set; } = 500;
    public bool Activo { get; set; } = true;
}

/// <summary>Avatar dentro de la colección de un estudiante.</summary>
public class EstudianteAvatar
{
    public int Id { get; set; }
    public int EstudianteId { get; set; }
    public Estudiante? Estudiante { get; set; }
    public int AvatarId { get; set; }
    public Avatar? Avatar { get; set; }
    public int Nivel { get; set; } = 1;
    /// <summary>XP invertida dentro del nivel actual.</summary>
    public int XpEnNivel { get; set; }
    public int XpTotalInvertida { get; set; }
    public DateTime DesbloqueadoEn { get; set; } = DateTime.UtcNow;
}
