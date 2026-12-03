using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using ReSi.Api.Data;
using ReSi.Api.Dtos;
using ReSi.Api.Models;
using ReSi.Api.Services;

namespace ReSi.Api.Controllers;

[ApiController]
[Route("api/auth")]
[EnableRateLimiting("acceso")] // límite de intentos por IP (ver Program.cs)
public class AuthController(AppDbContext db, TokenService tokens, AppConfig cfg) : ControllerBase
{
    /// <summary>Registro de estudiante. La elección del avatar inicial es permanente (regla 1).</summary>
    [HttpPost("register")]
    public async Task<ActionResult<AuthResponse>> Register(RegisterRequest req)
    {
        var username = req.Username.Trim().ToLowerInvariant();
        if (await db.Estudiantes.AnyAsync(e => e.Username == username))
            return Conflict(new { mensaje = "Ese nombre de usuario ya está en uso" });

        var curso = await db.Cursos.Include(c => c.Escuela)
            .FirstOrDefaultAsync(c => c.Id == req.CursoId && c.EscuelaId == req.EscuelaId);
        if (curso is null || curso.Escuela is not { Activa: true })
            return BadRequest(new { mensaje = "La escuela o el curso no son válidos" });

        var avatar = await db.Avatares.FirstOrDefaultAsync(a => a.Id == req.AvatarId && a.Activo);
        if (avatar is null) return BadRequest(new { mensaje = "El avatar elegido no existe" });

        var est = new Estudiante
        {
            NombreCompleto = req.NombreCompleto.Trim(),
            Username = username,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.Password),
            EscuelaId = req.EscuelaId,
            CursoId = req.CursoId,
            Turno = req.Turno,
            AvatarBaseId = avatar.Id,
        };
        var coleccion = new EstudianteAvatar { Estudiante = est, AvatarId = avatar.Id };
        db.EstudianteAvatares.Add(coleccion);
        await db.SaveChangesAsync();
        est.AvatarActivoId = coleccion.Id;
        await db.SaveChangesAsync();

        est.Escuela = curso.Escuela;
        est.Curso = curso;
        return new AuthResponse(tokens.Crear(est.Id, est.Username, Roles.Estudiante), Roles.Estudiante,
            est.ToDto(DateOnly.FromDateTime(cfg.AhoraLocal())));
    }

    [HttpPost("login")]
    public async Task<ActionResult<AuthResponse>> Login(LoginRequest req)
    {
        var username = req.Username.Trim().ToLowerInvariant();
        var est = await db.Estudiantes.Include(e => e.Escuela).Include(e => e.Curso)
            .FirstOrDefaultAsync(e => e.Username == username);
        if (est is null || !est.Activo || !BCrypt.Net.BCrypt.Verify(req.Password, est.PasswordHash))
            return Unauthorized(new { mensaje = "Usuario o contraseña incorrectos" });

        return new AuthResponse(tokens.Crear(est.Id, est.Username, Roles.Estudiante), Roles.Estudiante,
            est.ToDto(DateOnly.FromDateTime(cfg.AhoraLocal())));
    }

    [HttpPost("admin/login")]
    public async Task<ActionResult<AuthResponse>> AdminLogin(LoginRequest req)
    {
        var admin = await db.Administradores.FirstOrDefaultAsync(a => a.Username == req.Username.Trim());
        if (admin is null || !BCrypt.Net.BCrypt.Verify(req.Password, admin.PasswordHash))
            return Unauthorized(new { mensaje = "Usuario o contraseña incorrectos" });

        // El token va SÓLO en una cookie HttpOnly (el JavaScript del panel no lo ve ni lo guarda).
        SesionAdmin.Abrir(Response, tokens.Crear(admin.Id, admin.Username, Roles.Admin, SesionAdmin.Horas));
        return new AuthResponse("", Roles.Admin, new { admin.Id, admin.Username, admin.Nombre });
    }

    /// <summary>¿Hay una sesión de administrador abierta? (el panel lo consulta al cargar).</summary>
    [HttpGet("admin/sesion")]
    [Authorize(Roles = Roles.Admin)]
    [DisableRateLimiting]
    public async Task<IActionResult> SesionAdministrador()
    {
        var admin = await db.Administradores.FindAsync(User.UserId());
        if (admin is null)
        {
            SesionAdmin.Cerrar(Response);
            return Unauthorized(new { mensaje = "La sesión no es válida" });
        }
        return Ok(new { admin.Id, admin.Username, admin.Nombre });
    }

    /// <summary>Cierra la sesión del panel (borra la cookie).</summary>
    [HttpPost("admin/logout")]
    [DisableRateLimiting]
    public IActionResult CerrarSesionAdministrador()
    {
        SesionAdmin.Cerrar(Response);
        return NoContent();
    }
}
