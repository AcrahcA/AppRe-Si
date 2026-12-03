using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;

namespace ReSi.Api.Services;

public static class Roles
{
    public const string Estudiante = "Estudiante";
    public const string Admin = "Admin";
}

public class TokenService(AppConfig cfg)
{
    public string Crear(int id, string username, string rol, int? horas = null)
    {
        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, id.ToString()),
            new Claim(ClaimTypes.NameIdentifier, id.ToString()),
            new Claim(ClaimTypes.Name, username),
            new Claim(ClaimTypes.Role, rol),
        };
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(cfg.JwtSecret));
        var token = new JwtSecurityToken(
            issuer: cfg.JwtIssuer,
            audience: cfg.JwtAudience,
            claims: claims,
            expires: DateTime.UtcNow.AddHours(horas ?? cfg.JwtExpiresHours),
            signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));
        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}

public static class ClaimsExtensions
{
    public static int UserId(this ClaimsPrincipal user) =>
        int.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier) ?? throw new UnauthorizedAccessException());
}
