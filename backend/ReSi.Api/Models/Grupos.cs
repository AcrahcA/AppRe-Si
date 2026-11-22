namespace ReSi.Api.Models;

public class Grupo
{
    public int Id { get; set; }
    public int EscuelaId { get; set; }
    public string Nombre { get; set; } = "";
    public string Descripcion { get; set; } = "";
    /// <summary>"catalogo:hoja" para imágenes internas o ruta "/uploads/..." si se subió una.</summary>
    public string? Imagen { get; set; }
    public int CreadorId { get; set; }
    public bool MiembrosPuedenEditar { get; set; }
    public DateTime CreadoEn { get; set; } = DateTime.UtcNow;

    public List<GrupoMiembro> Miembros { get; set; } = new();
}

public class GrupoMiembro
{
    public int GrupoId { get; set; }
    public Grupo? Grupo { get; set; }
    public int EstudianteId { get; set; }
    public Estudiante? Estudiante { get; set; }
    public RolGrupo Rol { get; set; } = RolGrupo.Miembro;
    public DateTime UnidoEn { get; set; } = DateTime.UtcNow;
}

public class Mensaje
{
    public long Id { get; set; }
    public int GrupoId { get; set; }
    public int AutorId { get; set; }
    public Estudiante? Autor { get; set; }
    public string Texto { get; set; } = "";
    public DateTime EnviadoEn { get; set; } = DateTime.UtcNow;
}
