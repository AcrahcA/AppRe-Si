using ReSi.Api.Models;
using ReSi.Api.Services;

namespace ReSi.Api.Dtos;

public static class Mapper
{
    public static AvatarDto ToDto(this Avatar a) =>
        new(a.Id, a.Nombre, a.Clase, a.Clave, a.Descripcion, a.NombresEtapas, a.CostoDesbloqueo);

    public static EstudianteDto ToDto(this Estudiante e, DateOnly hoy) =>
        new(e.Id, e.NombreCompleto, e.Username, e.EscuelaId, e.Escuela?.Nombre ?? "", e.CursoId,
            e.Curso?.Nombre ?? "", e.Turno, e.XpBanco, e.TotalReciclajes, Racha.RachaVigente(e, hoy),
            e.RachaMaxima, e.VidasRacha, e.AvatarBaseId, e.AvatarActivoId, e.TemaPreferido);

    public static AvatarColeccionDto ToDto(this EstudianteAvatar ea, Estudiante e)
    {
        var etapa = Progresion.EtapaDe(ea.Nivel);
        var nombres = ea.Avatar!.NombresEtapas;
        string Nombre(int i) => i - 1 < nombres.Length ? nombres[i - 1] : $"Etapa {i}";
        return new AvatarColeccionDto(ea.Id, ea.Avatar.ToDto(), ea.Nivel, etapa, Nombre(etapa),
            etapa < Progresion.Etapas ? Nombre(etapa + 1) : null, ea.XpEnNivel,
            Progresion.XpParaSiguiente(ea.Nivel), ea.XpTotalInvertida, ea.Nivel >= Progresion.NivelMaximo,
            ea.AvatarId == e.AvatarBaseId, ea.Id == e.AvatarActivoId);
    }

    public static EntregaDto ToDto(this Entrega x) =>
        new(x.Id, x.FechaHora, x.Estado, x.MaterialDetectado, x.ConfianzaIA, x.MotivoRechazo, x.FotoPath,
            x.Tacho?.Ubicacion, x.MetodoValidacion, x.FechaCanje, x.ExpiraEn, x.XpOtorgada);
}
