using System.Security.Cryptography;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReSi.Api.Data;
using ReSi.Api.Dtos;
using ReSi.Api.Models;
using ReSi.Api.Services;

namespace ReSi.Api.Controllers;

/// <summary>Endpoints del panel web de administración.</summary>
[ApiController]
[Route("api/admin")]
[Authorize(Roles = Roles.Admin)]
public class AdminController(AppDbContext db, AppConfig cfg) : ControllerBase
{
    // ---------------- Estadísticas ----------------
    [HttpGet("estadisticas")]
    public async Task<object> Estadisticas()
    {
        var porEstado = await db.Entregas.GroupBy(e => e.Estado)
            .Select(g => new { estado = g.Key, cantidad = g.Count() }).ToListAsync();
        var porMaterial = await db.Entregas.Where(e => e.Estado == EstadoEntrega.Canjeado && e.MaterialDetectado != null)
            .GroupBy(e => e.MaterialDetectado).Select(g => new { material = g.Key, cantidad = g.Count() }).ToListAsync();
        var ranking = await db.Escuelas.Select(e => new
        {
            e.Id, e.Nombre,
            estudiantes = db.Estudiantes.Count(s => s.EscuelaId == e.Id),
            reciclajes = db.Entregas.Count(x => x.EscuelaId == e.Id && x.Estado == EstadoEntrega.Canjeado),
        }).OrderByDescending(x => x.reciclajes).ToListAsync();

        return new
        {
            escuelas = await db.Escuelas.CountAsync(),
            estudiantes = await db.Estudiantes.CountAsync(),
            tachos = await db.Tachos.CountAsync(),
            grupos = await db.Grupos.CountAsync(),
            entregasPorEstado = porEstado,
            reciclajesPorMaterial = porMaterial,
            rankingEscuelas = ranking,
        };
    }

    // ---------------- Escuelas ----------------
    [HttpGet("escuelas")]
    public async Task<object> Escuelas() => await db.Escuelas.OrderBy(e => e.Nombre)
        .Select(e => new { e.Id, e.Nombre, e.Direccion, e.Activa, cursos = e.Cursos.Count, recreos = e.Recreos.Count,
            tachos = e.Tachos.Count }).ToListAsync();

    [HttpGet("escuelas/{id:int}")]
    public async Task<IActionResult> Escuela(int id)
    {
        var e = await db.Escuelas.Include(x => x.Cursos).Include(x => x.Recreos).Include(x => x.Tachos)
            .AsSplitQuery().FirstOrDefaultAsync(x => x.Id == id);
        if (e is null) return NotFound();
        return Ok(new
        {
            e.Id, e.Nombre, e.Direccion, e.Activa,
            cursos = e.Cursos.OrderBy(c => c.Nombre).Select(c => new { c.Id, c.Nombre }),
            recreos = e.Recreos.OrderBy(r => r.Turno).ThenBy(r => r.HoraInicio).Select(r => new
                { r.Id, r.Nombre, r.Turno, r.Modalidad, r.HoraInicio, r.HoraFin, r.DiasSemana, r.Activo }),
            tachos = e.Tachos.OrderBy(t => t.Ubicacion).Select(t => new { t.Id, t.Ubicacion, t.NfcToken, t.QrCodigo, t.Activo }),
        });
    }

    [HttpPost("escuelas")]
    public async Task<IActionResult> CrearEscuela(EscuelaRequest req)
    {
        var e = new Escuela { Nombre = req.Nombre.Trim(), Direccion = req.Direccion?.Trim() ?? "", Activa = req.Activa };
        db.Escuelas.Add(e);
        await db.SaveChangesAsync();
        return Ok(new { e.Id });
    }

    [HttpPut("escuelas/{id:int}")]
    public async Task<IActionResult> EditarEscuela(int id, EscuelaRequest req)
    {
        var e = await db.Escuelas.FindAsync(id);
        if (e is null) return NotFound();
        e.Nombre = req.Nombre.Trim(); e.Direccion = req.Direccion?.Trim() ?? ""; e.Activa = req.Activa;
        await db.SaveChangesAsync();
        return NoContent();
    }

    [HttpDelete("escuelas/{id:int}")]
    public async Task<IActionResult> BorrarEscuela(int id)
    {
        if (await db.Estudiantes.AnyAsync(s => s.EscuelaId == id))
            return BadRequest(new { mensaje = "La escuela tiene estudiantes; desactivala en lugar de borrarla" });
        var e = await db.Escuelas.FindAsync(id);
        if (e is null) return NotFound();
        db.Escuelas.Remove(e);
        await db.SaveChangesAsync();
        return NoContent();
    }

    // ---------------- Cursos ----------------
    [HttpPost("escuelas/{escuelaId:int}/cursos")]
    public async Task<IActionResult> CrearCurso(int escuelaId, CursoRequest req)
    {
        if (!await db.Escuelas.AnyAsync(e => e.Id == escuelaId)) return NotFound();
        if (await db.Cursos.AnyAsync(c => c.EscuelaId == escuelaId && c.Nombre == req.Nombre.Trim()))
            return Conflict(new { mensaje = "El curso ya existe" });
        var c = new Curso { EscuelaId = escuelaId, Nombre = req.Nombre.Trim() };
        db.Cursos.Add(c);
        await db.SaveChangesAsync();
        return Ok(new { c.Id });
    }

    [HttpDelete("cursos/{id:int}")]
    public async Task<IActionResult> BorrarCurso(int id)
    {
        if (await db.Estudiantes.AnyAsync(s => s.CursoId == id))
            return BadRequest(new { mensaje = "Hay estudiantes asignados a este curso" });
        var c = await db.Cursos.FindAsync(id);
        if (c is null) return NotFound();
        db.Cursos.Remove(c);
        await db.SaveChangesAsync();
        return NoContent();
    }

    // ---------------- Recreos ----------------
    [HttpPost("escuelas/{escuelaId:int}/recreos")]
    public async Task<IActionResult> CrearRecreo(int escuelaId, RecreoRequest req)
    {
        if (!await db.Escuelas.AnyAsync(e => e.Id == escuelaId)) return NotFound();
        if (req.HoraFin <= req.HoraInicio) return BadRequest(new { mensaje = "La hora de fin debe ser posterior al inicio" });
        var r = new Recreo { EscuelaId = escuelaId };
        Aplicar(r, req);
        db.Recreos.Add(r);
        await db.SaveChangesAsync();
        return Ok(new { r.Id });
    }

    [HttpPut("recreos/{id:int}")]
    public async Task<IActionResult> EditarRecreo(int id, RecreoRequest req)
    {
        var r = await db.Recreos.FindAsync(id);
        if (r is null) return NotFound();
        if (req.HoraFin <= req.HoraInicio) return BadRequest(new { mensaje = "La hora de fin debe ser posterior al inicio" });
        Aplicar(r, req);
        await db.SaveChangesAsync();
        return NoContent();
    }

    static void Aplicar(Recreo r, RecreoRequest req)
    {
        r.Nombre = req.Nombre.Trim(); r.Turno = req.Turno; r.Modalidad = req.Modalidad;
        r.HoraInicio = req.HoraInicio; r.HoraFin = req.HoraFin; r.Activo = req.Activo;
        r.DiasSemana = req.DiasSemana is { Length: > 0 } d ? d.Distinct().Where(x => x is >= 0 and <= 6).ToArray() : [1, 2, 3, 4, 5];
    }

    [HttpDelete("recreos/{id:int}")]
    public async Task<IActionResult> BorrarRecreo(int id)
    {
        var r = await db.Recreos.FindAsync(id);
        if (r is null) return NotFound();
        db.Recreos.Remove(r);
        await db.SaveChangesAsync();
        return NoContent();
    }

    // ---------------- Tachos ----------------
    static string Codigo(string prefijo) => $"{prefijo}-{Convert.ToHexString(RandomNumberGenerator.GetBytes(12))}";

    [HttpGet("tachos")]
    public async Task<object> Tachos([FromQuery] int? escuelaId) =>
        await db.Tachos.Where(t => escuelaId == null || t.EscuelaId == escuelaId)
            .OrderBy(t => t.EscuelaId).ThenBy(t => t.Ubicacion)
            .Select(t => new { t.Id, t.EscuelaId, escuela = t.Escuela!.Nombre, t.Ubicacion, t.NfcToken, t.QrCodigo, t.Activo,
                canjes = db.Entregas.Count(e => e.TachoId == t.Id) })
            .ToListAsync();

    [HttpPost("tachos")]
    public async Task<IActionResult> CrearTacho(TachoRequest req)
    {
        if (!await db.Escuelas.AnyAsync(e => e.Id == req.EscuelaId)) return BadRequest(new { mensaje = "Escuela inválida" });
        var t = new Tacho
        {
            EscuelaId = req.EscuelaId, Ubicacion = req.Ubicacion.Trim(), Activo = req.Activo,
            NfcToken = string.IsNullOrWhiteSpace(req.NfcToken) ? Codigo("NFC") : req.NfcToken.Trim(),
            QrCodigo = string.IsNullOrWhiteSpace(req.QrCodigo) ? Codigo("RESI-TACHO") : req.QrCodigo.Trim(),
        };
        db.Tachos.Add(t);
        try { await db.SaveChangesAsync(); }
        catch (DbUpdateException) { return Conflict(new { mensaje = "El token NFC o el código QR ya existen" }); }
        return Ok(new { t.Id, t.NfcToken, t.QrCodigo });
    }

    [HttpPut("tachos/{id:int}")]
    public async Task<IActionResult> EditarTacho(int id, TachoRequest req)
    {
        var t = await db.Tachos.FindAsync(id);
        if (t is null) return NotFound();
        t.Ubicacion = req.Ubicacion.Trim(); t.Activo = req.Activo; t.EscuelaId = req.EscuelaId;
        if (!string.IsNullOrWhiteSpace(req.NfcToken)) t.NfcToken = req.NfcToken.Trim();
        if (!string.IsNullOrWhiteSpace(req.QrCodigo)) t.QrCodigo = req.QrCodigo.Trim();
        try { await db.SaveChangesAsync(); }
        catch (DbUpdateException) { return Conflict(new { mensaje = "El token NFC o el código QR ya existen" }); }
        return NoContent();
    }

    [HttpPost("tachos/{id:int}/regenerar")]
    public async Task<IActionResult> RegenerarTacho(int id)
    {
        var t = await db.Tachos.FindAsync(id);
        if (t is null) return NotFound();
        t.NfcToken = Codigo("NFC"); t.QrCodigo = Codigo("RESI-TACHO");
        await db.SaveChangesAsync();
        return Ok(new { t.NfcToken, t.QrCodigo });
    }

    [HttpDelete("tachos/{id:int}")]
    public async Task<IActionResult> BorrarTacho(int id)
    {
        var t = await db.Tachos.FindAsync(id);
        if (t is null) return NotFound();
        if (await db.Entregas.AnyAsync(e => e.TachoId == id)) { t.Activo = false; }
        else db.Tachos.Remove(t);
        await db.SaveChangesAsync();
        return NoContent();
    }

    // ---------------- Estudiantes ----------------
    [HttpGet("estudiantes")]
    public async Task<object> Estudiantes([FromQuery] int? escuelaId, [FromQuery] string? buscar)
    {
        var q = db.Estudiantes.AsQueryable();
        if (escuelaId is not null) q = q.Where(e => e.EscuelaId == escuelaId);
        if (!string.IsNullOrWhiteSpace(buscar))
        {
            var b = $"%{buscar.Trim()}%";
            q = q.Where(e => EF.Functions.ILike(e.NombreCompleto, b) || EF.Functions.ILike(e.Username, b));
        }
        return await q.OrderBy(e => e.NombreCompleto).Take(500).Select(e => new
        {
            e.Id, e.NombreCompleto, e.Username, escuela = e.Escuela!.Nombre, curso = e.Curso!.Nombre, e.Turno,
            e.XpBanco, e.TotalReciclajes, e.RachaActual, e.VidasRacha, e.Activo, e.CreadoEn,
        }).ToListAsync();
    }

    [HttpPut("estudiantes/{id:int}/activo")]
    public async Task<IActionResult> ActivarEstudiante(int id, [FromQuery] bool valor)
    {
        var e = await db.Estudiantes.FindAsync(id);
        if (e is null) return NotFound();
        e.Activo = valor;
        await db.SaveChangesAsync();
        return NoContent();
    }

    [HttpPut("estudiantes/{id:int}/password")]
    public async Task<IActionResult> ResetPassword(int id, ResetPasswordRequest req)
    {
        var e = await db.Estudiantes.FindAsync(id);
        if (e is null) return NotFound();
        e.PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.NuevaPassword);
        await db.SaveChangesAsync();
        return NoContent();
    }

    // ---------------- Entregas (auditoría) ----------------
    [HttpGet("entregas")]
    public async Task<object> Entregas([FromQuery] int? escuelaId, [FromQuery] EstadoEntrega? estado, [FromQuery] int pagina = 1)
    {
        var q = db.Entregas.AsQueryable();
        if (escuelaId is not null) q = q.Where(e => e.EscuelaId == escuelaId);
        if (estado is not null) q = q.Where(e => e.Estado == estado);
        var total = await q.CountAsync();
        var items = await q.OrderByDescending(e => e.FechaHora).Skip((Math.Max(pagina, 1) - 1) * 50).Take(50)
            .Select(e => new
            {
                e.Id, e.FechaHora, e.Estado, e.MaterialDetectado, e.ConfianzaIA, e.MotivoRechazo, e.FotoPath,
                estudiante = e.Estudiante!.NombreCompleto, usuario = e.Estudiante.Username,
                tacho = e.Tacho != null ? e.Tacho.Ubicacion : null, e.MetodoValidacion, e.FechaCanje, e.XpOtorgada,
            }).ToListAsync();
        return new { total, pagina, items };
    }

    // ---------------- Avatares ----------------
    [HttpGet("avatares")]
    public async Task<object> Avatares() => await db.Avatares.OrderBy(a => a.Id).ToListAsync();

    [HttpPost("avatares")]
    public async Task<IActionResult> CrearAvatar(AvatarRequest req)
    {
        if (req.NombresEtapas is not { Length: Progresion.Etapas })
            return BadRequest(new { mensaje = "Debe indicar el nombre de las 4 etapas" });
        var a = new Avatar();
        AplicarAvatar(a, req);
        db.Avatares.Add(a);
        await db.SaveChangesAsync();
        return Ok(new { a.Id });
    }

    [HttpPut("avatares/{id:int}")]
    public async Task<IActionResult> EditarAvatar(int id, AvatarRequest req)
    {
        var a = await db.Avatares.FindAsync(id);
        if (a is null) return NotFound();
        if (req.NombresEtapas is not { Length: Progresion.Etapas })
            return BadRequest(new { mensaje = "Debe indicar el nombre de las 4 etapas" });
        AplicarAvatar(a, req);
        await db.SaveChangesAsync();
        return NoContent();
    }

    static void AplicarAvatar(Avatar a, AvatarRequest r)
    {
        a.Nombre = r.Nombre.Trim(); a.Clase = r.Clase.Trim(); a.Clave = r.Clave.Trim().ToLowerInvariant();
        a.Descripcion = r.Descripcion?.Trim() ?? ""; a.NombresEtapas = r.NombresEtapas;
        a.CostoDesbloqueo = Math.Max(0, r.CostoDesbloqueo); a.Activo = r.Activo;
    }

    // ---------------- Grupos (moderación) ----------------
    [HttpGet("grupos")]
    public async Task<object> Grupos() => await db.Grupos.OrderByDescending(g => g.CreadoEn).Select(g => new
    {
        g.Id, g.Nombre, g.Descripcion, g.EscuelaId,
        escuela = db.Escuelas.Where(e => e.Id == g.EscuelaId).Select(e => e.Nombre).FirstOrDefault(),
        miembros = g.Miembros.Count, mensajes = db.Mensajes.Count(m => m.GrupoId == g.Id), g.CreadoEn,
    }).ToListAsync();

    [HttpDelete("grupos/{id:int}")]
    public async Task<IActionResult> BorrarGrupo(int id)
    {
        var g = await db.Grupos.FindAsync(id);
        if (g is null) return NotFound();
        await db.Mensajes.Where(m => m.GrupoId == id).ExecuteDeleteAsync();
        db.Grupos.Remove(g);
        await db.SaveChangesAsync();
        return NoContent();
    }

    [HttpGet("hora-servidor")]
    public object HoraServidor() => new { utc = DateTime.UtcNow, local = cfg.AhoraLocal(), zona = cfg.Zona.Id };
}
