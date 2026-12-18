using System.ComponentModel.DataAnnotations;
using ReSi.Api.Models;

namespace ReSi.Api.Dtos;

// ---------- Auth ----------
public record LoginRequest([Required] string Username, [Required] string Password);

public record RegisterRequest(
    [Required, StringLength(120, MinimumLength = 3)] string NombreCompleto,
    [Required, StringLength(40, MinimumLength = 3), RegularExpression("^[a-zA-Z0-9_.]+$",
        ErrorMessage = "El usuario sólo puede tener letras, números, punto y guion bajo")] string Username,
    [Required, StringLength(100, MinimumLength = 6)] string Password,
    int EscuelaId,
    int CursoId,
    Turno Turno,
    int AvatarId);

public record AuthResponse(string Token, string Rol, object Usuario);

// ---------- Público ----------
public record CursoDto(int Id, string Nombre);
public record EscuelaPublicaDto(int Id, string Nombre, string Direccion, List<CursoDto> Cursos);

public record AvatarDto(int Id, string Nombre, string Clase, string Clave, string Descripcion,
    string[] NombresEtapas, int CostoDesbloqueo);

// ---------- Estudiante ----------
public record EstudianteDto(int Id, string NombreCompleto, string Username, int EscuelaId, string Escuela,
    int CursoId, string Curso, Turno Turno, int XpBanco, int TotalReciclajes, int RachaActual,
    int RachaMaxima, int VidasRacha, int AvatarBaseId, int? AvatarActivoId, string? TemaPreferido);

public record AvatarColeccionDto(int Id, AvatarDto Avatar, int Nivel, int Etapa, string NombreEtapa,
    string? ProximaEtapa, int XpEnNivel, int XpParaSiguiente, int XpTotalInvertida, bool Completo,
    bool EsBase, bool EsActivo);

public record ProgresoHoyDto(int RecreosTranscurridos, int RecreosHoy, int ResiduosHoy, int MetaDiaria);

public record DashboardDto(EstudianteDto Estudiante, AvatarColeccionDto? AvatarActivo, ProgresoHoyDto Hoy,
    bool[] SemanaActual, int PendientesDeCanje, object Recreo);

public record InvertirXpRequest([Range(1, 1_000_000)] int Xp);
public record PushTokenRequest([Required] string Token);
public record TemaRequest([Required, RegularExpression("^(claro|oscuro|sistema)$")] string Tema);

// ---------- Entregas ----------
public record EntregaDto(int Id, DateTime FechaHora, EstadoEntrega Estado, string? MaterialDetectado,
    double? ConfianzaIA, string? MotivoRechazo, string? FotoUrl, string? Tacho, MetodoValidacion? MetodoValidacion,
    DateTime? FechaCanje, DateTime? ExpiraEn, int XpOtorgada);

public record CanjeRequest(MetodoValidacion Metodo, [Required] string Codigo);

// ---------- Grupos ----------
public record GrupoCrearRequest([Required, StringLength(60, MinimumLength = 2)] string Nombre,
    [StringLength(300)] string? Descripcion, string? Imagen);

public record GrupoEditarRequest([StringLength(60, MinimumLength = 2)] string? Nombre,
    [StringLength(300)] string? Descripcion, string? Imagen);

public record GrupoPermisosRequest(bool MiembrosPuedenEditar);
public record AgregarMiembroRequest([Required] string Username);
public record CambiarRolRequest(RolGrupo Rol);
public record MensajeRequest([Required, StringLength(1000, MinimumLength = 1)] string Texto);

public record MiembroDto(int EstudianteId, string NombreCompleto, string Username, RolGrupo Rol, DateTime UnidoEn);
public record GrupoResumenDto(int Id, string Nombre, string Descripcion, string? Imagen, int CantidadMiembros,
    RolGrupo MiRol, string? UltimoMensaje, DateTime? UltimoMensajeEn);
public record GrupoDetalleDto(int Id, string Nombre, string Descripcion, string? Imagen, int CreadorId,
    bool MiembrosPuedenEditar, RolGrupo MiRol, List<MiembroDto> Miembros);
public record MensajeDto(long Id, int AutorId, string Autor, string Texto, DateTime EnviadoEn);

// ---------- Administración ----------
public record EscuelaRequest([Required, StringLength(200)] string Nombre, [StringLength(300)] string Direccion, bool Activa = true);
public record CursoRequest([Required, StringLength(20)] string Nombre);
public record RecreoRequest([Required] string Nombre, Turno Turno, ModalidadRecreo Modalidad,
    TimeOnly HoraInicio, TimeOnly HoraFin, int[]? DiasSemana, bool Activo = true);
public record TachoRequest(int EscuelaId, [Required] string Ubicacion, string? NfcToken, string? QrCodigo, bool Activo = true);
public record AvatarRequest([Required] string Nombre, [Required] string Clase, [Required] string Clave,
    string Descripcion, string[] NombresEtapas, int CostoDesbloqueo, bool Activo = true);
public record ResetPasswordRequest([Required, StringLength(100, MinimumLength = 6)] string NuevaPassword);
