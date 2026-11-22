namespace ReSi.Api.Services;

/// <summary>Configuración leída de variables de entorno (.env).</summary>
public class AppConfig
{
    public string ConnectionString { get; init; } = "";
    public string JwtSecret { get; init; } = "";
    public string JwtIssuer { get; init; } = "resi-api";
    public string JwtAudience { get; init; } = "resi-clients";
    public int JwtExpiresHours { get; init; } = 72;
    public string[] CorsOrigins { get; init; } = [];
    public TimeZoneInfo Zona { get; init; } = TimeZoneInfo.Utc;
    public string? VisionApiUrl { get; init; }
    public string? VisionApiKey { get; init; }
    public int CanjeExpiracionMinutos { get; init; } = 30;
    public int XpPorCanje { get; init; } = 50;
    public int MetaDiariaResiduos { get; init; } = 3;
    public string? ExpoAccessToken { get; init; }
    public string AdminUsername { get; init; } = "admin";
    public string? AdminPassword { get; init; }
    public bool SeedDemo { get; init; }
    public string UploadsPath { get; init; } = "uploads";

    static string Env(string key, string? def = null) =>
        Environment.GetEnvironmentVariable(key) is { Length: > 0 } v ? v
        : def ?? throw new InvalidOperationException($"Falta la variable de entorno {key} (ver .env.example)");

    static int EnvInt(string key, int def) => int.TryParse(Environment.GetEnvironmentVariable(key), out var v) ? v : def;

    public static AppConfig FromEnvironment()
    {
        var secret = Env("JWT_SECRET");
        if (secret.Length < 32) throw new InvalidOperationException("JWT_SECRET debe tener al menos 32 caracteres");

        TimeZoneInfo zona;
        try { zona = TimeZoneInfo.FindSystemTimeZoneById(Env("SCHOOL_TIMEZONE", "America/Argentina/Buenos_Aires")); }
        catch { zona = TimeZoneInfo.Utc; }

        return new AppConfig
        {
            ConnectionString = ConstruirConexion(),
            JwtSecret = secret,
            JwtIssuer = Env("JWT_ISSUER", "resi-api"),
            JwtAudience = Env("JWT_AUDIENCE", "resi-clients"),
            JwtExpiresHours = EnvInt("JWT_EXPIRES_HOURS", 72),
            CorsOrigins = Env("CORS_ORIGINS", "http://localhost:5173")
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries),
            Zona = zona,
            VisionApiUrl = Environment.GetEnvironmentVariable("VISION_API_URL"),
            VisionApiKey = Environment.GetEnvironmentVariable("VISION_API_KEY"),
            CanjeExpiracionMinutos = EnvInt("CANJE_EXPIRACION_MINUTOS", 30),
            XpPorCanje = EnvInt("XP_POR_CANJE", 50),
            MetaDiariaResiduos = EnvInt("META_DIARIA_RESIDUOS", 3),
            ExpoAccessToken = Environment.GetEnvironmentVariable("EXPO_ACCESS_TOKEN"),
            AdminUsername = Env("ADMIN_USERNAME", "admin"),
            AdminPassword = Environment.GetEnvironmentVariable("ADMIN_PASSWORD"),
            SeedDemo = Env("SEED_DEMO_DATA", "false").Equals("true", StringComparison.OrdinalIgnoreCase),
            UploadsPath = Env("UPLOADS_PATH", Path.Combine(AppContext.BaseDirectory, "uploads")),
        };
    }

    /// <summary>
    /// Arma la cadena de conexión a PostgreSQL (local, Docker o Supabase).
    /// POSTGRES_SSL_MODE: Disable | Prefer | Require (Supabase) | VerifyFull.
    /// </summary>
    static string ConstruirConexion()
    {
        var b = new Npgsql.NpgsqlConnectionStringBuilder
        {
            Host = Env("POSTGRES_HOST", "localhost"),
            Port = int.Parse(Env("POSTGRES_PORT", "5432")),
            Database = Env("POSTGRES_DB"),
            Username = Env("POSTGRES_USER"),
            Password = Env("POSTGRES_PASSWORD"),
            SslMode = Enum.Parse<Npgsql.SslMode>(Env("POSTGRES_SSL_MODE", "Prefer"), ignoreCase: true),
            MaxPoolSize = EnvInt("POSTGRES_MAX_POOL", 20),
        };
        return b.ConnectionString;
    }

    /// <summary>Hora local de la escuela según el reloj del servidor.</summary>
    public DateTime AhoraLocal() => TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, Zona);
}
