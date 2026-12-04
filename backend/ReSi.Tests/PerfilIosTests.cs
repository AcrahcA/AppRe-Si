using System.Xml.Linq;
using ReSi.Api.Controllers;
using Xunit;

namespace ReSi.Tests;

public class PerfilIosTests
{
    [Fact]
    public void Perfil_EsPlistValido_ConWebClipAPantallaCompleta()
    {
        var xml = InstalarController.Perfil("https://appre-si.onrender.com/app/?origen=ios", "iVBORw0KGgo=");
        Assert.StartsWith("<?xml", xml);
        var doc = XDocument.Parse(xml, LoadOptions.None);
        var claves = doc.Descendants("key").Select(k => k.Value).ToList();
        Assert.Contains("com.apple.webClip.managed", doc.Descendants("string").Select(s => s.Value));
        Assert.Contains("FullScreen", claves);
        Assert.Contains("Icon", claves);
        Assert.Contains("https://appre-si.onrender.com/app/?origen=ios", doc.Descendants("string").Select(s => s.Value));
        Assert.Equal("Configuration", doc.Root!.Element("dict")!.Elements("key")
            .First(k => k.Value == "PayloadType").ElementsAfterSelf().First().Value);
    }

    [Fact]
    public void Perfil_EscapaLaDireccion()
    {
        var xml = InstalarController.Perfil("https://x.test/app/?a=1&b=<2>", null);
        var doc = XDocument.Parse(xml);
        Assert.Contains("https://x.test/app/?a=1&b=<2>", doc.Descendants("string").Select(s => s.Value));
        Assert.DoesNotContain("Icon", doc.Descendants("key").Select(k => k.Value));
    }
}
