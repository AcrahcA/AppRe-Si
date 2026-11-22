using ReSi.Api.Models;

namespace ReSi.Api.Services;

/// <summary>
/// Racha diaria: días hábiles consecutivos (lunes a viernes) con al menos un canje.
/// Las "vidas de racha" cubren días hábiles perdidos. Se gana 1 vida cada 5 días de racha (máx. 3).
/// </summary>
public static class Racha
{
    public const int MaxVidas = 3;

    static bool EsHabil(DateOnly d) => d.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday);

    static int DiasHabilesEntre(DateOnly desde, DateOnly hasta)
    {
        var n = 0;
        for (var d = desde.AddDays(1); d < hasta; d = d.AddDays(1)) if (EsHabil(d)) n++;
        return n;
    }

    public static void RegistrarActividad(Estudiante e, DateOnly hoy)
    {
        if (e.UltimoDiaRacha == hoy) return;

        if (e.UltimoDiaRacha is null) e.RachaActual = 1;
        else
        {
            var perdidos = DiasHabilesEntre(e.UltimoDiaRacha.Value, hoy);
            if (perdidos == 0) e.RachaActual++;
            else if (perdidos <= e.VidasRacha) { e.VidasRacha -= perdidos; e.RachaActual++; }
            else e.RachaActual = 1;
        }

        if (e.RachaActual % 5 == 0 && e.VidasRacha < MaxVidas) e.VidasRacha++;
        e.RachaMaxima = Math.Max(e.RachaMaxima, e.RachaActual);
        e.UltimoDiaRacha = hoy;
    }

    /// <summary>Racha vigente a la fecha (0 si ya se cortó y no alcanzan las vidas).</summary>
    public static int RachaVigente(Estudiante e, DateOnly hoy)
    {
        if (e.UltimoDiaRacha is null) return 0;
        var perdidos = DiasHabilesEntre(e.UltimoDiaRacha.Value, hoy);
        // si hoy es hábil y todavía no reciclo, no se cuenta como perdido hasta mañana
        return perdidos <= e.VidasRacha ? e.RachaActual : 0;
    }
}
