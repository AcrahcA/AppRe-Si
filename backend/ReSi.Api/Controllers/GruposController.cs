using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReSi.Api.Data;
using ReSi.Api.Dtos;
using ReSi.Api.Models;
using ReSi.Api.Services;

namespace ReSi.Api.Controllers;

/// <summary>Grupos libres con jerarquía Creador / Administrador / Miembro y chat interno.</summary>
[ApiController]
[Route("api/grupos")]
[Authorize(Roles = Roles.Estudiante)]
public class GruposController(AppDbContext db, PushService push, ArchivoService archivos) : ControllerBase
{
    int Yo => User.UserId();

    static bool EsAdmin(RolGrupo r) => r is RolGrupo.Creador or RolGrupo.Administrador;

    async Task<(Grupo? g, GrupoMiembro? yo)> CargarAsync(int id)
    {
        var g = await db.Grupos.Include(x => x.Miembros).ThenInclude(m => m.Estudiante)
            .FirstOrDefaultAsync(x => x.Id == id);
        return (g, g?.Miembros.FirstOrDefault(m => m.EstudianteId == Yo));
    }

    static GrupoDetalleDto Detalle(Grupo g, GrupoMiembro yo) =>
        new(g.Id, g.Nombre, g.Descripcion, g.Imagen, g.CreadorId, g.MiembrosPuedenEditar, yo.Rol,
            g.Miembros.OrderBy(m => m.Rol).ThenBy(m => m.Estudiante!.NombreCompleto)
                .Select(m => new MiembroDto(m.EstudianteId, m.Estudiante!.NombreCompleto, m.Estudiante.Username,
                    m.Rol, m.UnidoEn)).ToList());

    [HttpGet]
    public async Task<List<GrupoResumenDto>> MisGrupos()
    {
        var yo = Yo;
        return await db.GrupoMiembros.Where(m => m.EstudianteId == yo)
            .Select(m => new GrupoResumenDto(m.Grupo!.Id, m.Grupo.Nombre, m.Grupo.Descripcion, m.Grupo.Imagen,
                m.Grupo.Miembros.Count, m.Rol,
                db.Mensajes.Where(x => x.GrupoId == m.GrupoId).OrderByDescending(x => x.Id).Select(x => x.Texto).FirstOrDefault(),
                db.Mensajes.Where(x => x.GrupoId == m.GrupoId).OrderByDescending(x => x.Id)
                    .Select(x => (DateTime?)x.EnviadoEn).FirstOrDefault()))
            .ToListAsync();
    }

    [HttpPost]
    public async Task<ActionResult<GrupoDetalleDto>> Crear(GrupoCrearRequest req)
    {
        var est = await db.Estudiantes.FindAsync(Yo);
        var g = new Grupo
        {
            EscuelaId = est!.EscuelaId,
            Nombre = req.Nombre.Trim(),
            Descripcion = req.Descripcion?.Trim() ?? "",
            Imagen = req.Imagen,
            CreadorId = est.Id,
        };
        g.Miembros.Add(new GrupoMiembro { EstudianteId = est.Id, Rol = RolGrupo.Creador, Estudiante = est });
        db.Grupos.Add(g);
        await db.SaveChangesAsync();
        return Detalle(g, g.Miembros[0]);
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<GrupoDetalleDto>> Obtener(int id)
    {
        var (g, yo) = await CargarAsync(id);
        if (g is null || yo is null) return NotFound();
        return Detalle(g, yo);
    }

    /// <summary>Editar nombre/descr./imagen: admins, o miembros si el permiso está habilitado.</summary>
    [HttpPut("{id:int}")]
    public async Task<ActionResult<GrupoDetalleDto>> Editar(int id, GrupoEditarRequest req)
    {
        var (g, yo) = await CargarAsync(id);
        if (g is null || yo is null) return NotFound();
        if (!EsAdmin(yo.Rol) && !g.MiembrosPuedenEditar) return Forbid();

        if (!string.IsNullOrWhiteSpace(req.Nombre)) g.Nombre = req.Nombre.Trim();
        if (req.Descripcion is not null) g.Descripcion = req.Descripcion.Trim();
        if (req.Imagen is not null) g.Imagen = req.Imagen;
        await db.SaveChangesAsync();
        return Detalle(g, yo);
    }

    [HttpPost("{id:int}/imagen")]
    public async Task<ActionResult<GrupoDetalleDto>> SubirImagen(int id, IFormFile imagen)
    {
        var (g, yo) = await CargarAsync(id);
        if (g is null || yo is null) return NotFound();
        if (!EsAdmin(yo.Rol) && !g.MiembrosPuedenEditar) return Forbid();
        try { g.Imagen = await archivos.GuardarAsync(imagen, "grupos"); }
        catch (InvalidOperationException ex) { return BadRequest(new { mensaje = ex.Message }); }
        await db.SaveChangesAsync();
        return Detalle(g, yo);
    }

    [HttpPut("{id:int}/permisos")]
    public async Task<IActionResult> Permisos(int id, GrupoPermisosRequest req)
    {
        var (g, yo) = await CargarAsync(id);
        if (g is null || yo is null) return NotFound();
        if (!EsAdmin(yo.Rol)) return Forbid();
        g.MiembrosPuedenEditar = req.MiembrosPuedenEditar;
        await db.SaveChangesAsync();
        return NoContent();
    }

    /// <summary>Sólo administradores agregan integrantes (de la misma escuela).</summary>
    [HttpPost("{id:int}/miembros")]
    public async Task<ActionResult<GrupoDetalleDto>> Agregar(int id, AgregarMiembroRequest req)
    {
        var (g, yo) = await CargarAsync(id);
        if (g is null || yo is null) return NotFound();
        if (!EsAdmin(yo.Rol)) return Forbid();

        var username = req.Username.Trim().ToLowerInvariant();
        var nuevo = await db.Estudiantes.FirstOrDefaultAsync(e => e.Username == username && e.Activo);
        if (nuevo is null || nuevo.EscuelaId != g.EscuelaId)
            return BadRequest(new { mensaje = "No existe un estudiante con ese usuario en tu escuela" });
        if (g.Miembros.Any(m => m.EstudianteId == nuevo.Id))
            return Conflict(new { mensaje = "Ya es integrante del grupo" });

        g.Miembros.Add(new GrupoMiembro { EstudianteId = nuevo.Id, Estudiante = nuevo });
        await db.SaveChangesAsync();
        if (nuevo.ExpoPushToken is not null)
            _ = push.EnviarAsync([nuevo.ExpoPushToken], "Re Sí!", $"Te sumaron al grupo {g.Nombre}", new { grupoId = g.Id });
        return Detalle(g, yo);
    }

    /// <summary>Expulsar (admins) o salir del grupo (uno mismo). El creador no puede ser expulsado.</summary>
    [HttpDelete("{id:int}/miembros/{estudianteId:int}")]
    public async Task<IActionResult> Quitar(int id, int estudianteId)
    {
        var (g, yo) = await CargarAsync(id);
        if (g is null || yo is null) return NotFound();
        var objetivo = g.Miembros.FirstOrDefault(m => m.EstudianteId == estudianteId);
        if (objetivo is null) return NotFound();
        if (objetivo.Rol == RolGrupo.Creador)
            return BadRequest(new { mensaje = "El creador original no puede ser expulsado del grupo" });
        if (estudianteId != Yo && !EsAdmin(yo.Rol)) return Forbid();

        db.GrupoMiembros.Remove(objetivo);
        await db.SaveChangesAsync();
        return NoContent();
    }

    /// <summary>Nombrar o revocar administradores (nunca sobre el creador).</summary>
    [HttpPut("{id:int}/miembros/{estudianteId:int}/rol")]
    public async Task<IActionResult> CambiarRol(int id, int estudianteId, CambiarRolRequest req)
    {
        var (g, yo) = await CargarAsync(id);
        if (g is null || yo is null) return NotFound();
        if (!EsAdmin(yo.Rol)) return Forbid();
        if (req.Rol == RolGrupo.Creador) return BadRequest(new { mensaje = "El rol de creador no se puede asignar" });
        var objetivo = g.Miembros.FirstOrDefault(m => m.EstudianteId == estudianteId);
        if (objetivo is null) return NotFound();
        if (objetivo.Rol == RolGrupo.Creador)
            return BadRequest(new { mensaje = "El creador original no puede ser degradado" });

        objetivo.Rol = req.Rol;
        await db.SaveChangesAsync();
        return NoContent();
    }

    [HttpGet("{id:int}/mensajes")]
    public async Task<ActionResult<List<MensajeDto>>> Mensajes(int id, [FromQuery] long? despuesDe)
    {
        var yo = Yo;
        if (!await db.GrupoMiembros.AnyAsync(m => m.GrupoId == id && m.EstudianteId == yo)) return NotFound();
        var q = db.Mensajes.Where(m => m.GrupoId == id);
        if (despuesDe is not null) q = q.Where(m => m.Id > despuesDe);
        var lista = await q.OrderByDescending(m => m.Id).Take(100)
            .Select(m => new MensajeDto(m.Id, m.AutorId, m.Autor!.NombreCompleto, m.Texto, m.EnviadoEn))
            .ToListAsync();
        lista.Reverse();
        return lista;
    }

    /// <summary>Envía un mensaje y notifica por push al resto de los integrantes.</summary>
    [HttpPost("{id:int}/mensajes")]
    public async Task<ActionResult<MensajeDto>> Enviar(int id, MensajeRequest req)
    {
        var (g, yo) = await CargarAsync(id);
        if (g is null || yo is null) return NotFound();

        var m = new Mensaje { GrupoId = id, AutorId = Yo, Texto = req.Texto.Trim() };
        db.Mensajes.Add(m);
        await db.SaveChangesAsync();

        var tokens = g.Miembros.Where(x => x.EstudianteId != Yo && x.Estudiante!.ExpoPushToken != null)
            .Select(x => x.Estudiante!.ExpoPushToken!).ToList();
        var autor = yo.Estudiante!.NombreCompleto;
        _ = push.EnviarAsync(tokens, g.Nombre, $"{autor}: {m.Texto}", new { grupoId = g.Id });

        return new MensajeDto(m.Id, m.AutorId, autor, m.Texto, m.EnviadoEn);
    }
}
