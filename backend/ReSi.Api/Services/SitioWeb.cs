using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.FileProviders;

namespace ReSi.Api.Services;

/// <summary>
/// La API también sirve el sitio web completo (carpeta wwwroot, generada con `npm run publicar` en admin/):
///   /        → página de inicio        /admin → panel del administrador        /app → la app instalable (PWA)
/// Así todo vive en la misma dirección (https://appre-si.onrender.com): la app se instala desde ahí,
/// el panel usa la cookie de sesión del mismo sitio y no hace falta otro servicio en Render.
/// Las cabeceras de seguridad son las mismas que admin/scripts/cabeceras.mjs.
/// </summary>
public static class SitioWeb
{
    public const string CspSitio =
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
        "font-src 'self'; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'self'; " +
        "form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests";

    static bool EsDeLaApi(PathString p) => p.StartsWithSegments("/api") || p.StartsWithSegments("/uploads")
        || p.StartsWithSegments("/swagger");

    /// <summary>Cabeceras de seguridad y caché para una ruta del sitio (no de la API).</summary>
    public static void AplicarCabeceras(HttpContext ctx, string ruta)
    {
        var h = ctx.Response.Headers;
        h["X-Content-Type-Options"] = "nosniff";
        h["Referrer-Policy"] = "strict-origin-when-cross-origin";
        h["Cross-Origin-Opener-Policy"] = "same-origin";
        h["Permissions-Policy"] = "camera=(self), microphone=(), geolocation=(), payment=(), usb=()";
        if (ctx.Request.IsHttps) h["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains";

        if (ruta.StartsWith("/app", StringComparison.Ordinal))
        {
            // la CSP completa de la PWA va en su index.html; acá: que ningún otro sitio la meta en un iframe
            h["X-Frame-Options"] = "SAMEORIGIN";
            h["Content-Security-Policy"] = "frame-ancestors 'self'";
        }
        else
        {
            h["X-Frame-Options"] = "DENY";
            h["Content-Security-Policy"] = CspSitio;
        }
        if (ruta.StartsWith("/admin", StringComparison.Ordinal)) h["X-Robots-Tag"] = "noindex, nofollow";
        // el service worker vive en /app pero cubre todo el sitio: así la app se instala desde la página de inicio
        if (ruta == "/app/sw.js") h["Service-Worker-Allowed"] = "/";

        h["Cache-Control"] = ruta switch
        {
            _ when ruta.StartsWith("/assets/", StringComparison.Ordinal)
                || ruta.StartsWith("/app/_expo/static/", StringComparison.Ordinal) => "public, max-age=31536000, immutable",
            _ when !Path.HasExtension(ruta) || ruta.EndsWith(".html", StringComparison.Ordinal)
                || ruta.EndsWith(".js", StringComparison.Ordinal) || ruta.EndsWith(".webmanifest", StringComparison.Ordinal)
                || ruta.EndsWith(".css", StringComparison.Ordinal) => "no-cache",
            _ => "public, max-age=86400",
        };
    }

    /// <summary>Archivos del sitio (antes que la API). Si no hay sitio compilado en wwwroot, no hace nada.</summary>
    public static void UsarArchivos(WebApplication app)
    {
        if (!HayCarpeta(app)) return;
        var tipos = new FileExtensionContentTypeProvider();
        tipos.Mappings[".webmanifest"] = "application/manifest+json";
        tipos.Mappings[".wasm"] = "application/wasm";
        tipos.Mappings[".glb"] = "model/gltf-binary";
        tipos.Mappings[".ttf"] = "font/ttf";
        tipos.Mappings[".woff2"] = "font/woff2";
        tipos.Mappings[".webp"] = "image/webp";
        tipos.Mappings[".ico"] = "image/x-icon";
        tipos.Mappings[".apk"] = "application/vnd.android.package-archive";
        app.UseStaticFiles(new StaticFileOptions
        {
            ContentTypeProvider = tipos,
            OnPrepareResponse = c =>
            {
                var ruta = c.Context.Request.Path.Value ?? "/";
                AplicarCabeceras(c.Context, ruta);
                // el APK de Android se descarga como archivo (aparece "Descargando…" en el celular)
                if (ruta.EndsWith(".apk", StringComparison.Ordinal))
                {
                    c.Context.Response.Headers.ContentDisposition = "attachment; filename=\"ReSi.apk\"";
                    c.Context.Response.Headers.CacheControl = "no-cache";
                }
            },
        });
    }

    /// <summary>
    /// Navegación dentro del sitio (aplicaciones de una sola página): /app/… → app/index.html, el resto → index.html.
    /// Las rutas de la API que no existen siguen devolviendo 404.
    /// </summary>
    public static void MapearNavegacion(WebApplication app)
    {
        if (!HayCarpeta(app)) return;

        // Verificación de la app de Android (Digital Asset Links): con esto Android confía en que la app
        // com.resi.web es de este sitio y la abre a pantalla completa, sin la barra de direcciones de Chrome.
        app.MapGet("/.well-known/assetlinks.json", async ctx =>
        {
            var info = app.Environment.WebRootFileProvider.GetFileInfo("well-known/assetlinks.json");
            if (!info.Exists) { ctx.Response.StatusCode = StatusCodes.Status404NotFound; return; }
            ctx.Response.ContentType = "application/json";
            ctx.Response.Headers.CacheControl = "public, max-age=3600";
            ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
            await ctx.Response.SendFileAsync(info);
        }).DisableRateLimiting();

        app.MapFallback(async ctx =>
        {
            var p = ctx.Request.Path;
            if (EsDeLaApi(p) || Path.HasExtension(p.Value) || !HttpMethods.IsGet(ctx.Request.Method) && !HttpMethods.IsHead(ctx.Request.Method))
            {
                ctx.Response.StatusCode = StatusCodes.Status404NotFound;
                return;
            }
            var archivo = p.StartsWithSegments("/app") ? "app/index.html" : "index.html";
            var info = app.Environment.WebRootFileProvider.GetFileInfo(archivo);
            if (!info.Exists)
            {
                ctx.Response.StatusCode = StatusCodes.Status404NotFound;
                return;
            }
            AplicarCabeceras(ctx, p.Value ?? "/");
            ctx.Response.ContentType = "text/html; charset=utf-8";
            await ctx.Response.SendFileAsync(info);
        }).DisableRateLimiting();
    }

    static bool HayCarpeta(WebApplication app) =>
        app.Environment.WebRootFileProvider is not NullFileProvider
        && app.Environment.WebRootFileProvider.GetFileInfo("index.html").Exists;
}
