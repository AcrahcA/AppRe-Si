using System.Security;
using System.Text;
using Microsoft.AspNetCore.Mvc;

namespace ReSi.Api.Controllers;

/// <summary>
/// Instalación de la app en iPhone / iPad sin pasar por "Compartir → Agregar a inicio".
/// Entrega un perfil de configuración de Apple (.mobileconfig) con un "Web Clip": al instalarlo, iOS pone el ícono
/// de ReSí! en la pantalla de inicio y la app abre a pantalla completa, como cualquier app.
/// El perfil SÓLO contiene ese acceso directo (ningún permiso, VPN, certificado ni control del equipo)
/// y se puede borrar cuando se quiera desde Ajustes → General → VPN y gestión de dispositivos.
/// </summary>
[ApiController]
public class InstalarController(IWebHostEnvironment env) : ControllerBase
{
    // Identificadores fijos: si se vuelve a instalar, reemplaza al anterior en lugar de duplicarlo
    const string IdPerfil = "ar.resi.app.perfil";
    const string IdClip = "ar.resi.app.webclip";
    const string UuidPerfil = "5B0E6A4E-8C1F-4F7A-9D2B-3E6C1A7F0B11";
    const string UuidClip = "9C3D2F71-1A4B-4E8D-B6F2-7A0E5C9D4B22";

    [HttpGet("/instalar/ReSi.mobileconfig")]
    public IActionResult PerfilIos()
    {
        // La dirección sale del propio pedido: en Render es https://appre-si.onrender.com
        var url = $"{Request.Scheme}://{Request.Host.Value}/app/?origen=ios";
        var icono = env.WebRootFileProvider.GetFileInfo("app/iconos/apple-touch-icon.png");
        string? iconoBase64 = null;
        if (icono.Exists)
        {
            using var s = icono.CreateReadStream();
            using var ms = new MemoryStream();
            s.CopyTo(ms);
            iconoBase64 = Convert.ToBase64String(ms.ToArray());
        }

        var xml = Perfil(url, iconoBase64);
        Response.Headers.CacheControl = "no-store";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(Encoding.UTF8.GetBytes(xml), "application/x-apple-aspen-config", "ReSi.mobileconfig");
    }

    /// <summary>Arma el perfil (formato plist de Apple).</summary>
    public static string Perfil(string url, string? iconoBase64)
    {
        static string E(string t) => SecurityElement.Escape(t);
        var icono = iconoBase64 is null ? "" : $"\n\t\t\t<key>Icon</key>\n\t\t\t<data>{iconoBase64}</data>";
        return $"""
            <?xml version="1.0" encoding="UTF-8"?>
            <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
            <plist version="1.0">
            <dict>
            	<key>PayloadContent</key>
            	<array>
            		<dict>
            			<key>FullScreen</key>
            			<true/>
            			<key>IsRemovable</key>
            			<true/>{icono}
            			<key>Label</key>
            			<string>ReSí!</string>
            			<key>Precomposed</key>
            			<true/>
            			<key>URL</key>
            			<string>{E(url)}</string>
            			<key>PayloadDisplayName</key>
            			<string>App ReSí!</string>
            			<key>PayloadDescription</key>
            			<string>Agrega el ícono de la app ReSí! a la pantalla de inicio.</string>
            			<key>PayloadIdentifier</key>
            			<string>{IdClip}</string>
            			<key>PayloadType</key>
            			<string>com.apple.webClip.managed</string>
            			<key>PayloadUUID</key>
            			<string>{UuidClip}</string>
            			<key>PayloadVersion</key>
            			<integer>1</integer>
            		</dict>
            	</array>
            	<key>PayloadDisplayName</key>
            	<string>ReSí! · Separá residuos en tu escuela</string>
            	<key>PayloadDescription</key>
            	<string>Instala la app ReSí! en tu pantalla de inicio. Sólo agrega el ícono de la app: no cambia ninguna otra configuración del iPhone y la podés borrar cuando quieras.</string>
            	<key>PayloadOrganization</key>
            	<string>ReSí! · ET 20 y ET 37 · Escuelas Verdes</string>
            	<key>PayloadIdentifier</key>
            	<string>{IdPerfil}</string>
            	<key>PayloadRemovalDisallowed</key>
            	<false/>
            	<key>PayloadType</key>
            	<string>Configuration</string>
            	<key>PayloadUUID</key>
            	<string>{UuidPerfil}</string>
            	<key>PayloadVersion</key>
            	<integer>1</integer>
            </dict>
            </plist>
            """;
    }
}
