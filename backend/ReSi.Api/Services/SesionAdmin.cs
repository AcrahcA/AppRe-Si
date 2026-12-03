namespace ReSi.Api.Services;

/// <summary>
/// Sesión del panel de administración con COOKIE SEGURA (en vez de guardar el token en localStorage).
///
/// - HttpOnly: el JavaScript de la página no la puede leer (un script inyectado no puede robarla).
/// - Secure + prefijo "__Host-": sólo viaja por HTTPS, sólo para este mismo sitio y en toda la ruta.
/// - SameSite=Strict: el navegador no la manda en pedidos que vienen de otros sitios (frena CSRF).
/// - Además, todo pedido que modifica datos con esta cookie debe traer la cabecera X-ReSi-Csrf
///   (un formulario de otro sitio no puede agregar cabeceras): doble protección contra CSRF.
/// - Dura 8 horas (la app de los alumnos sigue usando su token Bearer como siempre).
/// </summary>
public static class SesionAdmin
{
    public const string CookieSegura = "__Host-resi_admin";
    public const string CookieLocal = "resi_admin"; // sólo en desarrollo por http://localhost
    public const string CabeceraCsrf = "X-ReSi-Csrf";
    public const int Horas = 8;

    static string NombreCookie(HttpRequest req) => req.IsHttps ? CookieSegura : CookieLocal;

    public static void Abrir(HttpResponse res, string token) =>
        res.Cookies.Append(NombreCookie(res.HttpContext.Request), token, new CookieOptions
        {
            HttpOnly = true,
            Secure = res.HttpContext.Request.IsHttps,
            SameSite = SameSiteMode.Strict,
            Path = "/",
            MaxAge = TimeSpan.FromHours(Horas),
            IsEssential = true,
        });

    public static void Cerrar(HttpResponse res)
    {
        foreach (var nombre in new[] { CookieSegura, CookieLocal })
            res.Cookies.Delete(nombre, new CookieOptions
            {
                Path = "/", Secure = nombre == CookieSegura, HttpOnly = true, SameSite = SameSiteMode.Strict,
            });
    }

    /// <summary>Token de la cookie, si el pedido no trae su propio "Authorization: Bearer".</summary>
    public static string? TokenDeCookie(HttpRequest req) =>
        req.Headers.Authorization.Count > 0 ? null
        : req.Cookies[CookieSegura] ?? req.Cookies[CookieLocal];

    /// <summary>
    /// Bloquea pedidos que modifican datos usando la cookie pero sin la cabecera anti-CSRF.
    /// </summary>
    public static async Task ProtegerCsrf(HttpContext ctx, Func<Task> siguiente)
    {
        var metodo = ctx.Request.Method;
        var modifica = !(HttpMethods.IsGet(metodo) || HttpMethods.IsHead(metodo) || HttpMethods.IsOptions(metodo));
        if (modifica && TokenDeCookie(ctx.Request) is not null && ctx.Request.Headers[CabeceraCsrf] != "1")
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            ctx.Response.ContentType = "application/json";
            await ctx.Response.WriteAsync("{\"mensaje\":\"Pedido bloqueado por seguridad (falta la cabecera anti-CSRF).\"}");
            return;
        }
        await siguiente();
    }
}
