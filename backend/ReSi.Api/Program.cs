using System.Security.Claims;
using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.HttpOverrides;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;
using ReSi.Api.Data;
using ReSi.Api.Services;
using ReSi.Api.Services.Entregas;
using ReSi.Api.Services.Vision;

// Carga el archivo .env (busca hacia arriba desde la carpeta actual). No pisa variables ya definidas (Docker).
DotNetEnv.Env.NoClobber().TraversePath().Load();

var cfg = AppConfig.FromEnvironment();
var builder = WebApplication.CreateBuilder(args);

// Render (y otros PaaS) indican el puerto en la variable PORT; en local se usa API_PORT o 5080.
var puerto = Environment.GetEnvironmentVariable("PORT") ?? Environment.GetEnvironmentVariable("API_PORT") ?? "5080";
builder.WebHost.UseUrls($"http://0.0.0.0:{puerto}");

builder.Services.AddSingleton(cfg);
// PostgreSQL (local, Docker o Supabase). Reintenta ante cortes transitorios de red,
// frecuentes con bases en la nube como Supabase.
builder.Services.AddDbContext<AppDbContext>(o => o.UseNpgsql(cfg.ConnectionString,
    npg => npg.EnableRetryOnFailure(maxRetryCount: 3, maxRetryDelay: TimeSpan.FromSeconds(5), errorCodesToAdd: null)));
builder.Services.AddScoped<TokenService>();
builder.Services.AddScoped<RecreoService>();
builder.Services.AddScoped<ArchivoService>();
builder.Services.AddScoped<EntregaService>();
builder.Services.AddHttpClient<PushService>();
if (string.IsNullOrWhiteSpace(cfg.VisionApiUrl))
    builder.Services.AddSingleton<IVisionService, MockVisionService>();
else
    builder.Services.AddHttpClient<IVisionService, HttpVisionService>(c => c.Timeout = TimeSpan.FromSeconds(20));

builder.Services.AddControllers().AddJsonOptions(o =>
{
    o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    o.JsonSerializerOptions.ReferenceHandler = ReferenceHandler.IgnoreCycles;
});

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidIssuer = cfg.JwtIssuer,
        ValidateAudience = true,
        ValidAudience = cfg.JwtAudience,
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(cfg.JwtSecret)),
        ClockSkew = TimeSpan.FromMinutes(1),
    };
    // El panel de administración manda el token en una cookie HttpOnly (ver Services/SesionAdmin.cs).
    // La app de los alumnos sigue usando "Authorization: Bearer".
    o.Events = new JwtBearerEvents
    {
        OnMessageReceived = ctx =>
        {
            ctx.Token ??= SesionAdmin.TokenDeCookie(ctx.Request);
            return Task.CompletedTask;
        },
    };
});
builder.Services.AddAuthorization();

// LÍMITES DE FRECUENCIA (seguridad y costos):
// - "acceso": login/registro, 30 intentos por minuto por IP (frena ataques de fuerza bruta;
//   no es más bajo porque todo un curso sale a internet por la misma IP de la escuela).
// - "escaneo": fotos a la IA, 6 por minuto por alumno (cada análisis tiene costo).
// - "general": resto de la API, 120 por minuto por usuario o IP.
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.OnRejected = async (ctx, ct) =>
    {
        ctx.HttpContext.Response.ContentType = "application/json";
        await ctx.HttpContext.Response.WriteAsync(
            "{\"mensaje\":\"Demasiados intentos seguidos. Esperá un momento y probá de nuevo.\"}", ct);
    };
    static string Clave(HttpContext h) =>
        h.User.FindFirstValue(ClaimTypes.NameIdentifier) is { } id ? $"u:{id}" : $"ip:{h.Connection.RemoteIpAddress}";

    o.AddPolicy("acceso", h => RateLimitPartition.GetFixedWindowLimiter($"ip:{h.Connection.RemoteIpAddress}",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1) }));
    o.AddPolicy("escaneo", h => RateLimitPartition.GetTokenBucketLimiter(Clave(h),
        _ => new TokenBucketRateLimiterOptions
        {
            TokenLimit = 6, TokensPerPeriod = 6, ReplenishmentPeriod = TimeSpan.FromMinutes(1), AutoReplenishment = true,
        }));
    o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(h => RateLimitPartition.GetFixedWindowLimiter(
        Clave(h), _ => new FixedWindowRateLimiterOptions { PermitLimit = 120, Window = TimeSpan.FromMinutes(1) }));
});

// Detrás del proxy de Render la IP real del alumno llega en X-Forwarded-For.
// Sin esto todos los pedidos parecen venir de la misma IP y los límites de arriba bloquearían a todos juntos.
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.ForwardLimit = 1; // se toma sólo la IP que agregó el proxy de Render (no se puede falsificar desde el cliente)
    o.KnownIPNetworks.Clear();
    o.KnownProxies.Clear();
});

builder.Services.AddCors(o => o.AddDefaultPolicy(p =>
    p.WithOrigins(cfg.CorsOrigins).AllowAnyHeader().AllowAnyMethod()));

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "Re Sí API", Version = "v1" });
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        Description = "Pegá el token JWT obtenido en /api/auth/login",
    });
    c.AddSecurityRequirement(doc => new OpenApiSecurityRequirement
    {
        [new OpenApiSecuritySchemeReference("Bearer", doc)] = [],
    });
});

var app = builder.Build();
app.UseForwardedHeaders();

// Aplica migraciones y datos iniciales al arrancar
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    var log = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();
    try
    {
        await db.Database.MigrateAsync();
        await Seeder.RunAsync(db, cfg, log);
    }
    catch (Exception ex)
    {
        log.LogCritical(ex, "No se pudo conectar o migrar la base de datos ({Host}). " +
            "Revisá POSTGRES_* en el .env y, si usás Supabase, que el proyecto no esté pausado.",
            Environment.GetEnvironmentVariable("POSTGRES_HOST"));
        throw;
    }
    log.LogInformation("Visión artificial: {Modo}", string.IsNullOrWhiteSpace(cfg.VisionApiUrl)
        ? "validador SIMULADO (VISION_API_URL vacío)" : "modelo de visión remoto (Roboflow)");
}

if (app.Environment.IsDevelopment() || Environment.GetEnvironmentVariable("ENABLE_SWAGGER") == "true")
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

// Sitio web (inicio + panel + app instalable) servido desde wwwroot, si está compilado
SitioWeb.UsarArchivos(app);

Directory.CreateDirectory(cfg.UploadsPath);
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(cfg.UploadsPath),
    RequestPath = "/uploads",
});

// Cabeceras de seguridad básicas
app.Use(async (ctx, next) =>
{
    var h = ctx.Response.Headers;
    h["X-Content-Type-Options"] = "nosniff";
    h["X-Frame-Options"] = "DENY";
    h["Referrer-Policy"] = "no-referrer";
    await next();
});

app.UseCors();
app.Use(SesionAdmin.ProtegerCsrf);
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.MapControllers();
SitioWeb.MapearNavegacion(app);

app.Run();
