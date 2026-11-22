using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReSi.Api.Data;
using ReSi.Api.Dtos;
using ReSi.Api.Models;
using ReSi.Api.Services;

namespace ReSi.Api.Controllers;

/// <summary>Ciclo de vida de una entrega: En análisis → Pendiente → Canjeado / Rechazado.</summary>
[ApiController]
[Route("api/entregas")]
[Authorize(Roles = Roles.Estudiante)]
public class EntregasController(
    AppDbContext db, AppConfig cfg, RecreoService recreos, IVisionService vision, ArchivoService archivos,
    ILogger<EntregasController> log) : ControllerBase
{
    /// <summary>Historial cronológico de entregas del estudiante (regla 9).</summary>
    [HttpGet]
    public async Task<List<EntregaDto>> Historial([FromQuery] EstadoEntrega? estado)
    {
        var id = User.UserId();
        await ExpirarPendientesAsync(id);
        var q = db.Entregas.Include(x => x.Tacho).Where(x => x.EstudianteId == id);
        if (estado is not null) q = q.Where(x => x.Estado == estado);
        return (await q.OrderByDescending(x => x.FechaHora).Take(200).ToListAsync()).Select(x => x.ToDto()).ToList();
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<EntregaDto>> Obtener(int id)
    {
        var x = await db.Entregas.Include(t => t.Tacho)
            .FirstOrDefaultAsync(t => t.Id == id && t.EstudianteId == User.UserId());
        return x is null ? NotFound() : x.ToDto();
    }

    /// <summary>
    /// Recibe la foto tomada con la cámara (la app bloquea la galería, regla 3),
    /// verifica el recreo activo (regla 2) y la valida con la IA.
    /// </summary>
    [HttpPost]
    [RequestSizeLimit(ArchivoService.MaxBytes + 1024 * 64)]
    public async Task<ActionResult<EntregaDto>> Crear(IFormFile foto, CancellationToken ct)
    {
        var est = await db.Estudiantes.FirstAsync(e => e.Id == User.UserId(), ct);
        var estado = await recreos.EstadoAsync(est.EscuelaId, est.Turno);

        var entrega = new Entrega { EstudianteId = est.Id, EscuelaId = est.EscuelaId, RecreoId = estado.RecreoActual?.Id };
        db.Entregas.Add(entrega);

        if (!estado.Activo)
        {
            entrega.Estado = EstadoEntrega.Rechazado;
            entrega.MotivoRechazo = "Intento fuera del horario de recreo";
            await db.SaveChangesAsync(ct);
            return UnprocessableEntity(entrega.ToDto());
        }

        try { entrega.FotoPath = await archivos.GuardarAsync(foto, "entregas"); }
        catch (InvalidOperationException ex) { return BadRequest(new { mensaje = ex.Message }); }

        entrega.Estado = EstadoEntrega.EnAnalisis;
        await db.SaveChangesAsync(ct);

        await using var stream = foto.OpenReadStream();
        var r = await vision.AnalizarAsync(stream, foto.FileName, ct);
        log.LogInformation("Entrega {Id}: IA valido={Valido} material={Material}", entrega.Id, r.Valido, r.Material);

        entrega.ConfianzaIA = r.Confianza;
        entrega.MaterialDetectado = r.Material;
        if (r.Valido)
        {
            entrega.Estado = EstadoEntrega.Pendiente;
            entrega.ExpiraEn = DateTime.UtcNow.AddMinutes(cfg.CanjeExpiracionMinutos);
        }
        else
        {
            entrega.Estado = EstadoEntrega.Rechazado;
            entrega.MotivoRechazo = r.Motivo ?? "Residuo no válido o imagen poco clara";
        }
        await db.SaveChangesAsync(ct);
        return entrega.ToDto();
    }

    /// <summary>Canje presencial en el tacho (NFC o QR). Libera +XP (regla 4).</summary>
    [HttpPost("{id:int}/canje")]
    public async Task<IActionResult> Canjear(int id, CanjeRequest req)
    {
        var est = await db.Estudiantes.FirstAsync(e => e.Id == User.UserId());
        var entrega = await db.Entregas.FirstOrDefaultAsync(x => x.Id == id && x.EstudianteId == est.Id);
        if (entrega is null) return NotFound();
        if (entrega.Estado != EstadoEntrega.Pendiente)
            return BadRequest(new { mensaje = "Esta entrega no está pendiente de canje" });

        if (entrega.ExpiraEn < DateTime.UtcNow)
        {
            entrega.Estado = EstadoEntrega.Rechazado;
            entrega.MotivoRechazo = "Expiró el tiempo para validar en el tacho";
            await db.SaveChangesAsync();
            return BadRequest(new { mensaje = entrega.MotivoRechazo });
        }

        var codigo = req.Codigo.Trim();
        var tacho = await db.Tachos.FirstOrDefaultAsync(t =>
            req.Metodo == MetodoValidacion.NFC ? t.NfcToken == codigo : t.QrCodigo == codigo);
        if (tacho is null || !tacho.Activo || tacho.EscuelaId != est.EscuelaId)
            return BadRequest(new { mensaje = "El tacho no es válido para tu escuela" });

        entrega.Estado = EstadoEntrega.Canjeado;
        entrega.TachoId = tacho.Id;
        entrega.MetodoValidacion = req.Metodo;
        entrega.FechaCanje = DateTime.UtcNow;
        entrega.XpOtorgada = cfg.XpPorCanje;

        est.XpBanco += cfg.XpPorCanje;
        est.TotalReciclajes++;
        Racha.RegistrarActividad(est, DateOnly.FromDateTime(cfg.AhoraLocal()));
        await db.SaveChangesAsync();

        entrega.Tacho = tacho;
        return Ok(new { entrega = entrega.ToDto(), xpBanco = est.XpBanco, rachaActual = est.RachaActual,
            totalReciclajes = est.TotalReciclajes });
    }

    async Task ExpirarPendientesAsync(int estudianteId)
    {
        var ahora = DateTime.UtcNow;
        await db.Entregas
            .Where(x => x.EstudianteId == estudianteId && x.Estado == EstadoEntrega.Pendiente && x.ExpiraEn < ahora)
            .ExecuteUpdateAsync(s => s
                .SetProperty(x => x.Estado, EstadoEntrega.Rechazado)
                .SetProperty(x => x.MotivoRechazo, "Expiró el tiempo para validar en el tacho"));
    }
}
