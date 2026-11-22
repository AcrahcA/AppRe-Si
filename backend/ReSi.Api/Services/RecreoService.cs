using Microsoft.EntityFrameworkCore;
using ReSi.Api.Data;
using ReSi.Api.Models;

namespace ReSi.Api.Services;

public record RecreoInfo(int Id, string Nombre, Turno Turno, ModalidadRecreo Modalidad, TimeOnly HoraInicio, TimeOnly HoraFin)
{
    public static RecreoInfo? De(Recreo? r) =>
        r is null ? null : new(r.Id, r.Nombre, r.Turno, r.Modalidad, r.HoraInicio, r.HoraFin);
}

public record EstadoRecreo(
    bool Activo,
    RecreoInfo? RecreoActual,
    RecreoInfo? Proximo,
    int? MinutosParaProximo,
    int? MinutosRestantes,
    int RecreosHoy,
    int RecreosTranscurridosHoy,
    DateTime HoraServidor);

/// <summary>Calcula si hay un recreo activo según la hora del servidor (regla de negocio 2).</summary>
public class RecreoService(AppDbContext db, AppConfig cfg)
{
    public async Task<EstadoRecreo> EstadoAsync(int escuelaId, Turno turno)
    {
        var ahora = cfg.AhoraLocal();
        var recreos = await db.Recreos
            .AsNoTracking()
            .Where(r => r.EscuelaId == escuelaId && r.Turno == turno && r.Activo)
            .OrderBy(r => r.HoraInicio)
            .ToListAsync();
        return Calcular(recreos, ahora);
    }

    public static EstadoRecreo Calcular(List<Recreo> recreos, DateTime ahora)
    {
        var hora = TimeOnly.FromDateTime(ahora);
        var dia = (int)ahora.DayOfWeek;
        var hoy = recreos.Where(r => r.DiasSemana.Contains(dia)).OrderBy(r => r.HoraInicio).ToList();

        var actual = hoy.FirstOrDefault(r => hora >= r.HoraInicio && hora < r.HoraFin);
        var transcurridos = hoy.Count(r => hora >= r.HoraInicio);

        Recreo? proximo = null;
        int? minutos = null;
        // Buscar el próximo recreo en los siguientes 7 días
        for (var d = 0; d < 8 && proximo is null; d++)
        {
            var fecha = ahora.Date.AddDays(d);
            var candidatos = recreos
                .Where(r => r.DiasSemana.Contains((int)fecha.DayOfWeek))
                .OrderBy(r => r.HoraInicio)
                .Where(r => d > 0 || r.HoraInicio > hora);
            var c = candidatos.FirstOrDefault();
            if (c is not null)
            {
                proximo = c;
                minutos = (int)Math.Ceiling((fecha + c.HoraInicio.ToTimeSpan() - ahora).TotalMinutes);
            }
        }

        int? restantes = actual is null ? null
            : (int)Math.Ceiling((actual.HoraFin.ToTimeSpan() - hora.ToTimeSpan()).TotalMinutes);

        return new EstadoRecreo(actual is not null, RecreoInfo.De(actual), RecreoInfo.De(proximo), minutos, restantes, hoy.Count, transcurridos, ahora);
    }
}
