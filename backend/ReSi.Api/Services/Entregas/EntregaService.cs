using Microsoft.EntityFrameworkCore;
using ReSi.Api.Data;
using ReSi.Api.Models;
using ReSi.Api.Services.Vision;

namespace ReSi.Api.Services.Entregas;

/// <summary>Resultado de una operación de negocio: éxito con valor o error con código HTTP sugerido.</summary>
public record Resultado<T>(T? Valor, string? Error = null, int Status = 200)
{
    public bool Ok => Error is null;
    public static Resultado<T> Exito(T valor) => new(valor);
    public static Resultado<T> Falla(string error, int status = 400, T? valor = default) => new(valor, error, status);
}

public record CanjeResultado(Entrega Entrega, int XpBanco, int RachaActual, int TotalReciclajes);

/// <summary>
/// Ciclo de vida de una entrega de reciclaje:
/// En análisis → Pendiente (IA aprobó) → Canjeado (validó en el tacho) / Rechazado.
/// </summary>
public class EntregaService(
    AppDbContext db, AppConfig cfg, RecreoService recreos, IVisionService vision, ArchivoService archivos,
    ILogger<EntregaService> log)
{
    const string MotivoExpirado = "Expiró el tiempo para validar en el tacho";
    /// <summary>Máximo de entregas aprobadas esperando el canje: evita acumular escaneos sin tirar el residuo.</summary>
    public const int MaxPendientes = 5;

    /// <summary>Registra la foto, verifica el recreo (regla 2) y la valida con la IA.</summary>
    public async Task<Resultado<Entrega>> CrearAsync(int estudianteId, IFormFile foto, CancellationToken ct)
    {
        var est = await db.Estudiantes.FirstAsync(e => e.Id == estudianteId, ct);

        await ExpirarPendientesAsync(est.Id);
        var pendientes = await db.Entregas.CountAsync(x => x.EstudianteId == est.Id && x.Estado == EstadoEntrega.Pendiente, ct);
        if (pendientes >= MaxPendientes)
            return Resultado<Entrega>.Falla($"Tenés {pendientes} residuos sin validar. Llevalos al tacho antes de escanear otro.", 409);

        var estado = await recreos.EstadoAsync(est.EscuelaId, est.Turno);

        var entrega = new Entrega { EstudianteId = est.Id, EscuelaId = est.EscuelaId, RecreoId = estado.RecreoActual?.Id };
        db.Entregas.Add(entrega);

        if (!estado.Activo)
        {
            entrega.Estado = EstadoEntrega.Rechazado;
            entrega.MotivoRechazo = "Intento fuera del horario de recreo";
            await db.SaveChangesAsync(ct);
            return Resultado<Entrega>.Falla(entrega.MotivoRechazo, StatusCodes.Status422UnprocessableEntity, entrega);
        }

        try { entrega.FotoPath = await archivos.GuardarAsync(foto, "entregas"); }
        catch (InvalidOperationException ex) { return Resultado<Entrega>.Falla(ex.Message); }

        entrega.Estado = EstadoEntrega.EnAnalisis;
        await db.SaveChangesAsync(ct);

        await using var stream = foto.OpenReadStream();
        var r = await vision.AnalizarAsync(stream, foto.FileName, ct);
        log.LogInformation("Entrega {Id}: IA valido={Valido} material={Material} confianza={Conf:0.00}",
            entrega.Id, r.Valido, r.Material, r.Confianza);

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
        return Resultado<Entrega>.Exito(entrega);
    }

    /// <summary>Canje presencial: valida el tacho (NFC o QR) de la misma escuela y libera XP (regla 4).</summary>
    public async Task<Resultado<CanjeResultado>> CanjearAsync(int estudianteId, int entregaId, MetodoValidacion metodo, string codigo)
    {
        var est = await db.Estudiantes.FirstAsync(e => e.Id == estudianteId);
        var entrega = await db.Entregas.FirstOrDefaultAsync(x => x.Id == entregaId && x.EstudianteId == est.Id);
        if (entrega is null) return Resultado<CanjeResultado>.Falla("Entrega no encontrada", 404);
        if (entrega.Estado != EstadoEntrega.Pendiente)
            return Resultado<CanjeResultado>.Falla("Esta entrega no está pendiente de canje");

        if (entrega.ExpiraEn < DateTime.UtcNow)
        {
            entrega.Estado = EstadoEntrega.Rechazado;
            entrega.MotivoRechazo = MotivoExpirado;
            await db.SaveChangesAsync();
            return Resultado<CanjeResultado>.Falla(MotivoExpirado);
        }

        var tacho = await BuscarTachoAsync(est.EscuelaId, metodo, codigo);
        if (tacho is null)
        {
            log.LogWarning("Canje rechazado: código {Metodo} no coincide con ningún tacho activo de la escuela {Escuela}",
                metodo, est.EscuelaId);
            return Resultado<CanjeResultado>.Falla(metodo == MetodoValidacion.NFC
                ? "Ese sticker NFC no corresponde a un tacho activo de tu escuela"
                : "Ese código QR no corresponde a un tacho activo de tu escuela");
        }

        entrega.Estado = EstadoEntrega.Canjeado;
        entrega.TachoId = tacho.Id;
        entrega.Tacho = tacho;
        entrega.MetodoValidacion = metodo;
        entrega.FechaCanje = DateTime.UtcNow;
        entrega.XpOtorgada = cfg.XpPorCanje;

        est.XpBanco += cfg.XpPorCanje;
        est.TotalReciclajes++;
        Racha.RegistrarActividad(est, DateOnly.FromDateTime(cfg.AhoraLocal()));
        await db.SaveChangesAsync();

        return Resultado<CanjeResultado>.Exito(new CanjeResultado(entrega, est.XpBanco, est.RachaActual, est.TotalReciclajes));
    }

    /// <summary>
    /// Busca el tacho comparando códigos normalizados (mayúsculas, sin espacios, ':' ni '-'),
    /// así un ID de chip "04:a2:3b" coincide con "04A23B" cargado en el panel.
    /// </summary>
    async Task<Tacho?> BuscarTachoAsync(int escuelaId, MetodoValidacion metodo, string codigo)
    {
        var buscado = CodigoTacho.Normalizar(codigo);
        if (buscado.Length == 0) return null;
        var tachos = await db.Tachos.Where(t => t.EscuelaId == escuelaId && t.Activo).ToListAsync();
        return tachos.FirstOrDefault(t =>
            CodigoTacho.Normalizar(metodo == MetodoValidacion.NFC ? t.NfcToken : t.QrCodigo) == buscado)
            // Tolerancia: algunos alumnos graban el código del QR en el sticker NFC (o viceversa)
            ?? tachos.FirstOrDefault(t =>
                CodigoTacho.Normalizar(metodo == MetodoValidacion.NFC ? t.QrCodigo : t.NfcToken) == buscado);
    }

    /// <summary>Marca como rechazadas las entregas pendientes cuyo plazo de canje venció.</summary>
    public Task<int> ExpirarPendientesAsync(int estudianteId)
    {
        var ahora = DateTime.UtcNow;
        return db.Entregas
            .Where(x => x.EstudianteId == estudianteId && x.Estado == EstadoEntrega.Pendiente && x.ExpiraEn < ahora)
            .ExecuteUpdateAsync(s => s
                .SetProperty(x => x.Estado, EstadoEntrega.Rechazado)
                .SetProperty(x => x.MotivoRechazo, MotivoExpirado));
    }
}
