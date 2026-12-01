using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using ReSi.Api.Data;
using ReSi.Api.Dtos;
using ReSi.Api.Models;
using ReSi.Api.Services;
using ReSi.Api.Services.Entregas;

namespace ReSi.Api.Controllers;

/// <summary>Endpoints de entregas. La lógica de negocio vive en <see cref="EntregaService"/>.</summary>
[ApiController]
[Route("api/entregas")]
[Authorize(Roles = Roles.Estudiante)]
public class EntregasController(AppDbContext db, EntregaService entregas) : ControllerBase
{
    /// <summary>Historial cronológico de entregas del estudiante (regla 9).</summary>
    [HttpGet]
    public async Task<List<EntregaDto>> Historial([FromQuery] EstadoEntrega? estado)
    {
        var id = User.UserId();
        await entregas.ExpirarPendientesAsync(id);
        var q = db.Entregas.AsNoTracking().Include(x => x.Tacho).Where(x => x.EstudianteId == id);
        if (estado is not null) q = q.Where(x => x.Estado == estado);
        return (await q.OrderByDescending(x => x.FechaHora).Take(200).ToListAsync()).Select(x => x.ToDto()).ToList();
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<EntregaDto>> Obtener(int id)
    {
        var x = await db.Entregas.AsNoTracking().Include(t => t.Tacho)
            .FirstOrDefaultAsync(t => t.Id == id && t.EstudianteId == User.UserId());
        return x is null ? NotFound() : x.ToDto();
    }

    /// <summary>Recibe la foto tomada con la cámara (la app bloquea la galería, regla 3) y la valida con la IA.</summary>
    [HttpPost]
    [EnableRateLimiting("escaneo")] // 6 fotos por minuto por alumno
    [RequestSizeLimit(ArchivoService.MaxBytes + 1024 * 64)]
    public async Task<ActionResult<EntregaDto>> Crear(IFormFile foto, CancellationToken ct)
    {
        var r = await entregas.CrearAsync(User.UserId(), foto, ct);
        if (r.Ok) return r.Valor!.ToDto();
        // Fuera de recreo se devuelve 422 con la entrega rechazada para que la app la muestre
        return r.Valor is not null
            ? StatusCode(r.Status, r.Valor.ToDto())
            : StatusCode(r.Status, new { mensaje = r.Error });
    }

    /// <summary>Canje presencial en el tacho (NFC o QR). Libera +XP (regla 4).</summary>
    [HttpPost("{id:int}/canje")]
    public async Task<IActionResult> Canjear(int id, CanjeRequest req)
    {
        var r = await entregas.CanjearAsync(User.UserId(), id, req.Metodo, req.Codigo);
        if (!r.Ok) return StatusCode(r.Status, new { mensaje = r.Error });
        var c = r.Valor!;
        return Ok(new { entrega = c.Entrega.ToDto(), xpBanco = c.XpBanco, rachaActual = c.RachaActual,
            totalReciclajes = c.TotalReciclajes });
    }
}
