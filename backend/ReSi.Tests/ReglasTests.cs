using ReSi.Api.Models;
using ReSi.Api.Services;
using ReSi.Api.Services.Vision;
using Xunit;

namespace ReSi.Tests;

/// <summary>Pruebas de las reglas de negocio puras (no necesitan base de datos).</summary>
public class ReglasTests
{
    [Theory]
    [InlineData("04:A2:3B:1C", "04a23b1c")]
    [InlineData(" NFC-DEMO-PATIO\n", "nfcdemopatio")]
    public void CodigoTacho_normaliza_formatos_de_lectores(string leido, string cargado) =>
        Assert.Equal(CodigoTacho.Normalizar(cargado), CodigoTacho.Normalizar(leido));

    [Theory]
    [InlineData(new byte[] { 0xFF, 0xD8, 0xFF, 0xE0, 0, 0, 0, 0, 0, 0, 0, 0 }, ".jpg")]
    [InlineData(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0 }, ".png")]
    [InlineData(new byte[] { (byte)'R', (byte)'I', (byte)'F', (byte)'F', 0, 0, 0, 0, (byte)'W', (byte)'E', (byte)'B', (byte)'P' }, ".webp")]
    [InlineData(new byte[] { (byte)'<', (byte)'s', (byte)'v', (byte)'g', 0, 0, 0, 0, 0, 0, 0, 0 }, null)]
    [InlineData(new byte[] { (byte)'M', (byte)'Z', 0x90, 0, 0, 0, 0, 0, 0, 0, 0, 0 }, null)]
    public void Archivo_se_valida_por_su_firma_y_no_por_el_nombre(byte[] cabecera, string? esperado) =>
        Assert.Equal(esperado, ArchivoService.DetectarExtension(cabecera));

    [Fact]
    public void Parser_roboflow_deteccion_toma_la_mejor_prediccion()
    {
        var r = RespuestaVisionParser.Interpretar(
            """{"predictions":[{"class":"trash","confidence":0.2},{"class":"plastic_bottle","confidence":0.91}]}""");
        Assert.NotNull(r);
        Assert.True(r!.Valido);
        Assert.Equal("Plástico PET", r.Material);
    }

    [Fact]
    public void Parser_roboflow_sin_predicciones_rechaza() =>
        Assert.False(RespuestaVisionParser.Interpretar("""{"predictions":[]}""")!.Valido);

    [Fact]
    public void Parser_rechaza_basura_y_baja_confianza()
    {
        Assert.False(RespuestaVisionParser.Evaluar("garbage", 0.9).Valido);
        Assert.False(RespuestaVisionParser.Evaluar("plastic", 0.1).Valido);
    }

    [Fact]
    public void Parser_acepta_formato_del_servicio_yolo_local()
    {
        var r = RespuestaVisionParser.Interpretar(
            """{"valido":true,"material":"Botella / Reciclable","confianza":0.8,"motivo":null}""");
        Assert.True(r!.Valido);
        Assert.Equal(0.8, r.Confianza);
    }

    [Fact]
    public void Progresion_sube_niveles_y_detecta_cambio_de_etapa()
    {
        var av = new EstudianteAvatar { Nivel = 1 };
        var r = Progresion.Invertir(av, 100 + 150); // nivel 1→2 (100) y 2→3 (150)
        Assert.Equal(3, av.Nivel);
        Assert.True(r.CambioEtapa);
        Assert.Equal(250, r.XpUsada);
    }

    [Fact]
    public void Racha_usa_vidas_para_cubrir_dias_perdidos()
    {
        var e = new Estudiante { RachaActual = 4, VidasRacha = 1, UltimoDiaRacha = new DateOnly(2026, 11, 23) }; // lunes
        Racha.RegistrarActividad(e, new DateOnly(2026, 11, 25)); // miércoles (perdió el martes)
        Assert.Equal(5, e.RachaActual);
        Assert.Equal(1, e.VidasRacha); // gastó 1 y ganó 1 al llegar a 5
    }
}
