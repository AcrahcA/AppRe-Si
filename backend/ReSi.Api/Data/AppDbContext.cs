using Microsoft.EntityFrameworkCore;
using ReSi.Api.Models;

namespace ReSi.Api.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<Escuela> Escuelas => Set<Escuela>();
    public DbSet<Curso> Cursos => Set<Curso>();
    public DbSet<Recreo> Recreos => Set<Recreo>();
    public DbSet<Tacho> Tachos => Set<Tacho>();
    public DbSet<Administrador> Administradores => Set<Administrador>();
    public DbSet<Estudiante> Estudiantes => Set<Estudiante>();
    public DbSet<Avatar> Avatares => Set<Avatar>();
    public DbSet<EstudianteAvatar> EstudianteAvatares => Set<EstudianteAvatar>();
    public DbSet<Entrega> Entregas => Set<Entrega>();
    public DbSet<Grupo> Grupos => Set<Grupo>();
    public DbSet<GrupoMiembro> GrupoMiembros => Set<GrupoMiembro>();
    public DbSet<Mensaje> Mensajes => Set<Mensaje>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        // Enums guardados como texto para que la base sea legible
        b.Entity<Recreo>().Property(r => r.Turno).HasConversion<string>();
        b.Entity<Recreo>().Property(r => r.Modalidad).HasConversion<string>();
        b.Entity<Estudiante>().Property(e => e.Turno).HasConversion<string>();
        b.Entity<Entrega>().Property(e => e.Estado).HasConversion<string>();
        b.Entity<Entrega>().Property(e => e.MetodoValidacion).HasConversion<string>();
        b.Entity<GrupoMiembro>().Property(m => m.Rol).HasConversion<string>();

        b.Entity<Escuela>().Property(e => e.Nombre).HasMaxLength(200);
        b.Entity<Curso>().HasIndex(c => new { c.EscuelaId, c.Nombre }).IsUnique();

        b.Entity<Tacho>().HasIndex(t => t.NfcToken).IsUnique();
        b.Entity<Tacho>().HasIndex(t => t.QrCodigo).IsUnique();

        b.Entity<Administrador>().HasIndex(a => a.Username).IsUnique();

        b.Entity<Estudiante>().HasIndex(e => e.Username).IsUnique();
        b.Entity<Estudiante>().Property(e => e.Username).HasMaxLength(40);
        b.Entity<Estudiante>().HasOne(e => e.Curso).WithMany().OnDelete(DeleteBehavior.Restrict);
        b.Entity<Estudiante>().HasOne(e => e.Escuela).WithMany().OnDelete(DeleteBehavior.Restrict);
        b.Entity<Estudiante>().HasOne(e => e.AvatarBase).WithMany().OnDelete(DeleteBehavior.Restrict);

        b.Entity<EstudianteAvatar>().HasIndex(x => new { x.EstudianteId, x.AvatarId }).IsUnique();
        b.Entity<EstudianteAvatar>().HasOne(x => x.Avatar).WithMany().OnDelete(DeleteBehavior.Restrict);

        b.Entity<Entrega>().HasIndex(e => new { e.EstudianteId, e.FechaHora });
        b.Entity<Entrega>().HasOne(e => e.Estudiante).WithMany().OnDelete(DeleteBehavior.Restrict);
        b.Entity<Entrega>().HasOne(e => e.Tacho).WithMany().OnDelete(DeleteBehavior.Restrict);

        b.Entity<GrupoMiembro>().HasKey(m => new { m.GrupoId, m.EstudianteId });
        b.Entity<Grupo>().HasMany(g => g.Miembros).WithOne(m => m.Grupo!).HasForeignKey(m => m.GrupoId);
        b.Entity<Mensaje>().HasIndex(m => new { m.GrupoId, m.Id });
    }
}
