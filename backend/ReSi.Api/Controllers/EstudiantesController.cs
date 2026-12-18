using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ReSi.Api.Data;
using ReSi.Api.Dtos;
using ReSi.Api.Models;
using ReSi.Api.Services;

namespace ReSi.Api.Controllers;

[ApiController]
[Route("api/me")]
[Authorize(Roles = Roles.Estudiante)]
public class EstudiantesController(AppDbContext db, AppConfig cfg, RecreoService recreos) : ControllerBase
{
    async Task<Estudiante> Yo() =>
        await db.Estudiantes.Include(e => e.Escuela).Include(e => e.Curso)
            .FirstAsync(e => e.Id == User.UserId());

    [HttpGet]
    public async Task<EstudianteDto> Perfil() => (await Yo()).ToDto(DateOnly.FromDateTime(cfg.AhoraLocal()));

    /// <summary>Datos de la pantalla de inicio.</summary>
    [HttpGet("dashboard")]
    public async Task<DashboardDto> Dashboard()
    {
        var e = await Yo();
        var ahora = cfg.AhoraLocal();
        var hoy = DateOnly.FromDateTime(ahora);

        var activo = await db.EstudianteAvatares.Include(x => x.Avatar)
            .FirstOrDefaultAsync(x => x.Id == e.AvatarActivoId);

        // Rango de la semana actual (lunes a viernes) en UTC
        var lunes = ahora.Date.AddDays(-(((int)ahora.DayOfWeek + 6) % 7));
        var desdeUtc = TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(lunes, DateTimeKind.Unspecified), cfg.Zona);
        var canjesSemana = await db.Entregas
            .Where(x => x.EstudianteId == e.Id && x.Estado == EstadoEntrega.Canjeado && x.FechaCanje >= desdeUtc)
            .Select(x => x.FechaCanje!.Value).ToListAsync();
        var semana = new bool[5];
        var residuosHoy = 0;
        foreach (var f in canjesSemana)
        {
            var local = TimeZoneInfo.ConvertTimeFromUtc(f, cfg.Zona);
            var idx = ((int)local.DayOfWeek + 6) % 7;
            if (idx < 5) semana[idx] = true;
            if (DateOnly.FromDateTime(local) == hoy) residuosHoy++;
        }

        var pendientes = await db.Entregas.CountAsync(x => x.EstudianteId == e.Id && x.Estado == EstadoEntrega.Pendiente
            && x.ExpiraEn > DateTime.UtcNow);
        var estado = await recreos.EstadoAsync(e.EscuelaId, e.Turno);

        return new DashboardDto(e.ToDto(hoy), activo?.ToDto(e),
            new ProgresoHoyDto(estado.RecreosTranscurridosHoy, estado.RecreosHoy, residuosHoy, cfg.MetaDiariaResiduos),
            semana, pendientes, estado);
    }

    [HttpPut("push-token")]
    public async Task<IActionResult> PushToken(PushTokenRequest req)
    {
        var e = await db.Estudiantes.FindAsync(User.UserId());
        e!.ExpoPushToken = req.Token;
        await db.SaveChangesAsync();
        return NoContent();
    }

    [HttpPut("tema")]
    public async Task<IActionResult> Tema(TemaRequest req)
    {
        var e = await db.Estudiantes.FindAsync(User.UserId());
        e!.TemaPreferido = req.Tema;
        await db.SaveChangesAsync();
        return NoContent();
    }
}
