using System.Text;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;
using ReSi.Api.Data;
using ReSi.Api.Services;

// Carga el archivo .env (busca hacia arriba desde la carpeta actual). No pisa variables ya definidas (Docker).
DotNetEnv.Env.NoClobber().TraversePath().Load();

var cfg = AppConfig.FromEnvironment();
var builder = WebApplication.CreateBuilder(args);

var puerto = Environment.GetEnvironmentVariable("API_PORT") ?? "5080";
builder.WebHost.UseUrls($"http://0.0.0.0:{puerto}");

builder.Services.AddSingleton(cfg);
builder.Services.AddDbContext<AppDbContext>(o => o.UseNpgsql(cfg.ConnectionString));
builder.Services.AddScoped<TokenService>();
builder.Services.AddScoped<RecreoService>();
builder.Services.AddScoped<ArchivoService>();
builder.Services.AddHttpClient<PushService>();
if (string.IsNullOrWhiteSpace(cfg.VisionApiUrl))
    builder.Services.AddSingleton<IVisionService, MockVisionService>();
else
    builder.Services.AddHttpClient<IVisionService, HttpVisionService>(c => c.Timeout = TimeSpan.FromSeconds(30));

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
});
builder.Services.AddAuthorization();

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

// Aplica migraciones y datos iniciales al arrancar
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    var log = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();
    await db.Database.MigrateAsync();
    await Seeder.RunAsync(db, cfg, log);
}

if (app.Environment.IsDevelopment() || Environment.GetEnvironmentVariable("ENABLE_SWAGGER") == "true")
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

Directory.CreateDirectory(cfg.UploadsPath);
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(cfg.UploadsPath),
    RequestPath = "/uploads",
});

app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

app.Run();
