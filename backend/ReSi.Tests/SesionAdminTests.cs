using Microsoft.AspNetCore.Http;
using ReSi.Api.Services;
using Xunit;

namespace ReSi.Tests;

/// <summary>Protección de la sesión del panel (cookie HttpOnly + cabecera anti-CSRF).</summary>
public class SesionAdminTests
{
    static DefaultHttpContext Pedido(string metodo, string? cookie = null, string? bearer = null, bool csrf = false)
    {
        var ctx = new DefaultHttpContext();
        ctx.Request.Method = metodo;
        if (cookie is not null) ctx.Request.Headers.Cookie = $"{SesionAdmin.CookieSegura}={cookie}";
        if (bearer is not null) ctx.Request.Headers.Authorization = $"Bearer {bearer}";
        if (csrf) ctx.Request.Headers[SesionAdmin.CabeceraCsrf] = "1";
        ctx.Response.Body = new MemoryStream();
        return ctx;
    }

    static async Task<bool> Pasa(HttpContext ctx)
    {
        var paso = false;
        await SesionAdmin.ProtegerCsrf(ctx, () => { paso = true; return Task.CompletedTask; });
        return paso;
    }

    [Fact]
    public async Task Post_con_cookie_y_sin_cabecera_csrf_se_bloquea()
    {
        var ctx = Pedido("POST", cookie: "abc");
        Assert.False(await Pasa(ctx));
        Assert.Equal(403, ctx.Response.StatusCode);
    }

    [Fact]
    public async Task Post_con_cookie_y_cabecera_csrf_pasa() =>
        Assert.True(await Pasa(Pedido("DELETE", cookie: "abc", csrf: true)));

    [Fact]
    public async Task Get_con_cookie_pasa_sin_cabecera() =>
        Assert.True(await Pasa(Pedido("GET", cookie: "abc")));

    [Fact]
    public async Task App_de_alumnos_con_bearer_no_necesita_cabecera()
    {
        var ctx = Pedido("POST", bearer: "xyz");
        Assert.True(await Pasa(ctx));
        Assert.Null(SesionAdmin.TokenDeCookie(ctx.Request));
    }

    [Fact]
    public void El_token_se_lee_de_la_cookie_si_no_hay_bearer() =>
        Assert.Equal("abc", SesionAdmin.TokenDeCookie(Pedido("GET", cookie: "abc").Request));
}
