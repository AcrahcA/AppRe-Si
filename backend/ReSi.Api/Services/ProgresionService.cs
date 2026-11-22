using ReSi.Api.Models;

namespace ReSi.Api.Services;

/// <summary>
/// Reglas de evolución de avatares: 4 etapas x 2 niveles = 8 niveles (según la especificación:
/// Etapa 1 = niveles 1-2, Etapa 2 = 3-4, Etapa 3 = 5-6, Etapa 4 = 7-8).
/// </summary>
public static class Progresion
{
    public const int NivelesPorEtapa = 2;
    public const int Etapas = 4;
    public const int NivelMaximo = NivelesPorEtapa * Etapas;

    public static int EtapaDe(int nivel) => Math.Min(Etapas, (nivel - 1) / NivelesPorEtapa + 1);

    /// <summary>XP necesaria para pasar del nivel indicado al siguiente.</summary>
    public static int XpParaSiguiente(int nivel) => nivel >= NivelMaximo ? 0 : 100 + 50 * (nivel - 1);

    public record ResultadoInversion(int XpUsada, int NivelAnterior, int NivelNuevo, bool SubioNivel, bool CambioEtapa);

    /// <summary>Invierte XP en un avatar, subiendo de nivel las veces que corresponda.</summary>
    public static ResultadoInversion Invertir(EstudianteAvatar av, int xp)
    {
        var nivelAnterior = av.Nivel;
        var usada = 0;
        while (xp > 0 && av.Nivel < NivelMaximo)
        {
            var falta = XpParaSiguiente(av.Nivel) - av.XpEnNivel;
            var aporte = Math.Min(falta, xp);
            av.XpEnNivel += aporte;
            xp -= aporte;
            usada += aporte;
            if (av.XpEnNivel >= XpParaSiguiente(av.Nivel))
            {
                av.Nivel++;
                av.XpEnNivel = 0;
            }
        }
        av.XpTotalInvertida += usada;
        return new ResultadoInversion(usada, nivelAnterior, av.Nivel, av.Nivel > nivelAnterior,
            EtapaDe(av.Nivel) > EtapaDe(nivelAnterior));
    }
}
