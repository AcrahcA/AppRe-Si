using Microsoft.EntityFrameworkCore;
using ReSi.Api.Models;
using ReSi.Api.Services;

namespace ReSi.Api.Data;

/// <summary>Carga datos iniciales: avatares, administrador y (opcional) una escuela demo.</summary>
public static class Seeder
{
    public static async Task RunAsync(AppDbContext db, AppConfig cfg, ILogger log)
    {
        if (!await db.Avatares.AnyAsync())
        {
            db.Avatares.AddRange(
                new Avatar { Nombre = "Tomate", Clave = "tomate", Clase = "Verdura", CostoDesbloqueo = 500,
                    Descripcion = "Crece con cada botella que separás.",
                    NombresEtapas = ["Brote", "Hoja", "Flor", "Fruto"] },
                new Avatar { Nombre = "Mariposa", Clave = "mariposa", Clase = "Insecto", CostoDesbloqueo = 500,
                    Descripcion = "De oruga a mariposa separando residuos.",
                    NombresEtapas = ["Huevo", "Oruga", "Crisálida", "Mariposa"] },
                new Avatar { Nombre = "Hornero", Clave = "hornero", Clase = "Animal", CostoDesbloqueo = 500,
                    Descripcion = "Construye su nido con lo que separás.",
                    NombresEtapas = ["Huevo", "Pichón", "Juvenil", "Hornero"] });
            await db.SaveChangesAsync();
            log.LogInformation("Avatares iniciales creados");
        }

        if (!string.IsNullOrEmpty(cfg.AdminPassword) &&
            !await db.Administradores.AnyAsync(a => a.Username == cfg.AdminUsername))
        {
            db.Administradores.Add(new Administrador
            {
                Username = cfg.AdminUsername,
                Nombre = "Administrador",
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(cfg.AdminPassword),
            });
            await db.SaveChangesAsync();
            log.LogInformation("Administrador inicial '{User}' creado", cfg.AdminUsername);
        }

        if (cfg.SeedDemo && !await db.Escuelas.AnyAsync())
        {
            var todos = new[] { 0, 1, 2, 3, 4, 5, 6 };
            var esc = new Escuela
            {
                Nombre = "Escuela Técnica Demo",
                Direccion = "Av. Siempre Verde 123",
                Cursos = new[] { "5° 1°", "5° 2°", "6° 1°", "6° 2°", "7° 1°" }.Select(n => new Curso { Nombre = n }).ToList(),
                Recreos =
                [
                    new() { Nombre = "1er recreo", Turno = Turno.Manana, HoraInicio = new(9, 20), HoraFin = new(9, 35) },
                    new() { Nombre = "2do recreo", Turno = Turno.Manana, HoraInicio = new(11, 0), HoraFin = new(11, 15) },
                    new() { Nombre = "Recreo de taller", Turno = Turno.Tarde, Modalidad = ModalidadRecreo.Taller,
                        HoraInicio = new(15, 30), HoraFin = new(15, 50) },
                    // Ventana siempre abierta para probar la app en desarrollo
                    new() { Nombre = "Recreo de prueba (demo)", Turno = Turno.Manana, HoraInicio = new(0, 0),
                        HoraFin = new(23, 59), DiasSemana = todos },
                    new() { Nombre = "Recreo de prueba (demo)", Turno = Turno.Tarde, HoraInicio = new(0, 0),
                        HoraFin = new(23, 59), DiasSemana = todos },
                ],
                Tachos =
                [
                    new() { Ubicacion = "Patio central", NfcToken = "NFC-DEMO-PATIO", QrCodigo = "RESI-TACHO-DEMO-PATIO" },
                    new() { Ubicacion = "Pasillo planta alta", NfcToken = "NFC-DEMO-PASILLO", QrCodigo = "RESI-TACHO-DEMO-PASILLO" },
                ],
            };
            db.Escuelas.Add(esc);
            await db.SaveChangesAsync();
            log.LogInformation("Escuela demo creada");
        }
    }
}
