using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReSi.Api.Data;
using ReSi.Api.Dtos;
using ReSi.Api.Services;

namespace ReSi.Api.Controllers;

[ApiController]
[Route("api/avatares")]
[Authorize(Roles = Roles.Estudiante)]
public class AvataresController(AppDbContext db) : ControllerBase
{
    /// <summary>Colección del estudiante + avatares que todavía puede desbloquear.</summary>
    [HttpGet]
    public async Task<object> Coleccion()
    {
        var e = await db.Estudiantes.FirstAsync(x => x.Id == User.UserId());
        var mios = await db.EstudianteAvatares.Include(x => x.Avatar)
            .Where(x => x.EstudianteId == e.Id).OrderBy(x => x.Id).ToListAsync();
        var idsMios = mios.Select(m => m.AvatarId).ToHashSet();
        var bloqueados = await db.Avatares.Where(a => a.Activo && !idsMios.Contains(a.Id)).ToListAsync();
        return new
        {
            xpBanco = e.XpBanco,
            coleccion = mios.Select(m => m.ToDto(e)),
            bloqueados = bloqueados.Select(a => a.ToDto()),
        };
    }

    /// <summary>Invierte XP del banco en un avatar de la colección (regla 5).</summary>
    [HttpPost("{id:int}/invertir")]
    public async Task<IActionResult> Invertir(int id, InvertirXpRequest req)
    {
        var e = await db.Estudiantes.FirstAsync(x => x.Id == User.UserId());
        var av = await db.EstudianteAvatares.Include(x => x.Avatar)
            .FirstOrDefaultAsync(x => x.Id == id && x.EstudianteId == e.Id);
        if (av is null) return NotFound();
        if (req.Xp > e.XpBanco) return BadRequest(new { mensaje = "No tenés suficiente XP en el banco" });
        if (av.Nivel >= Progresion.NivelMaximo) return BadRequest(new { mensaje = "Este avatar ya está completo" });

        var r = Progresion.Invertir(av, req.Xp);
        e.XpBanco -= r.XpUsada;
        await db.SaveChangesAsync();
        return Ok(new { resultado = r, avatar = av.ToDto(e), xpBanco = e.XpBanco });
    }

    /// <summary>Elige qué avatar se muestra en el inicio.</summary>
    [HttpPost("{id:int}/activar")]
    public async Task<IActionResult> Activar(int id)
    {
        var e = await db.Estudiantes.FirstAsync(x => x.Id == User.UserId());
        if (!await db.EstudianteAvatares.AnyAsync(x => x.Id == id && x.EstudianteId == e.Id)) return NotFound();
        e.AvatarActivoId = id;
        await db.SaveChangesAsync();
        return NoContent();
    }

    /// <summary>Desbloquea un avatar nuevo pagando XP del banco.</summary>
    [HttpPost("desbloquear/{avatarId:int}")]
    public async Task<IActionResult> Desbloquear(int avatarId)
    {
        var e = await db.Estudiantes.FirstAsync(x => x.Id == User.UserId());
        var avatar = await db.Avatares.FirstOrDefaultAsync(a => a.Id == avatarId && a.Activo);
        if (avatar is null) return NotFound();
        if (await db.EstudianteAvatares.AnyAsync(x => x.EstudianteId == e.Id && x.AvatarId == avatarId))
            return Conflict(new { mensaje = "Ya tenés este avatar" });
        if (e.XpBanco < avatar.CostoDesbloqueo)
            return BadRequest(new { mensaje = $"Necesitás {avatar.CostoDesbloqueo} XP para desbloquearlo" });

        e.XpBanco -= avatar.CostoDesbloqueo;
        db.EstudianteAvatares.Add(new() { EstudianteId = e.Id, AvatarId = avatarId });
        await db.SaveChangesAsync();
        return Ok(new { xpBanco = e.XpBanco });
    }
}
