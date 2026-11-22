using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ReSi.Api.Data;
using ReSi.Api.Services;

namespace ReSi.Api.Controllers;

[ApiController]
[Route("api/recreos")]
[Authorize(Roles = Roles.Estudiante)]
public class RecreosController(AppDbContext db, RecreoService recreos) : ControllerBase
{
    /// <summary>Indica si la cámara de reciclaje está habilitada (recreo activo) según la hora del servidor.</summary>
    [HttpGet("estado")]
    public async Task<EstadoRecreo> Estado()
    {
        var e = await db.Estudiantes.FindAsync(User.UserId());
        return await recreos.EstadoAsync(e!.EscuelaId, e.Turno);
    }
}
