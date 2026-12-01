using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReSi.Api.Data;
using ReSi.Api.Dtos;

namespace ReSi.Api.Controllers;

/// <summary>Datos públicos necesarios para el registro.</summary>
[ApiController]
[Route("api/public")]
public class PublicController(AppDbContext db) : ControllerBase
{
    [HttpGet("escuelas")]
    public async Task<List<EscuelaPublicaDto>> Escuelas() =>
        await db.Escuelas.Where(e => e.Activa).OrderBy(e => e.Nombre)
            .Select(e => new EscuelaPublicaDto(e.Id, e.Nombre, e.Direccion,
                e.Cursos.OrderBy(c => c.Nombre).Select(c => new CursoDto(c.Id, c.Nombre)).ToList()))
            .ToListAsync();

    [HttpGet("avatares")]
    public async Task<List<AvatarDto>> Avatares() =>
        (await db.Avatares.Where(a => a.Activo).OrderBy(a => a.Id).ToListAsync()).Select(a => a.ToDto()).ToList();

    /// <summary>Estado de la API y de la conexión a la base (útil para detectar un Supabase pausado).</summary>
    [HttpGet("/api/health")]
    public async Task<IActionResult> Health(CancellationToken ct)
    {
        bool baseOk;
        try { baseOk = await db.Database.CanConnectAsync(ct); }
        catch { baseOk = false; }
        var cuerpo = new { ok = baseOk, baseDeDatos = baseOk ? "conectada" : "sin conexión", hora = DateTime.UtcNow };
        return baseOk ? Ok(cuerpo) : StatusCode(StatusCodes.Status503ServiceUnavailable, cuerpo);
    }
}
