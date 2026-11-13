using Roblox.Rendering;
using Roblox.Website.Middleware;
using System.Text.Json.Serialization;
using InfluxDB.Client.Api.Client;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.FileProviders;
using Microsoft.Net.Http.Headers;
using Roblox;
using Roblox.Services;
using Roblox.Services.App.FeatureFlags;
using Roblox.Website.Controllers.Internal;
using Roblox.Website.Hubs;
var domain = AppDomain.CurrentDomain;
// Set a timeout interval of 5 seconds.
domain.SetData("REGEX_DEFAULT_MATCH_TIMEOUT", TimeSpan.FromSeconds(5));

IConfiguration configuration = new ConfigurationBuilder()
    .AddJsonFile("appsettings.json")
    .AddEnvironmentVariables()
    .Build();

var builder = WebApplication.CreateBuilder(args);

// DB and distributed cache. Render's linked Postgres resource commonly exposes
// DATABASE_URL as a postgres:// or postgresql:// URI. Keep the legacy Postgres
// setting supported for existing deployments.
var databaseConnectionString = configuration["DATABASE_URL"];
if (string.IsNullOrWhiteSpace(databaseConnectionString) ||
    databaseConnectionString.Equals("SET_IN_RENDER_ENVIRONMENT", StringComparison.OrdinalIgnoreCase))
{
    databaseConnectionString = configuration.GetSection("Postgres").Value;
}

if (string.IsNullOrWhiteSpace(databaseConnectionString) ||
    databaseConnectionString.Equals("SET_IN_RENDER_ENVIRONMENT", StringComparison.OrdinalIgnoreCase))
{
    throw new InvalidOperationException("Postgres is not configured. Link the Temporia Postgres database to this backend service as DATABASE_URL, or set the legacy Postgres connection string.");
}

if (Uri.TryCreate(databaseConnectionString, UriKind.Absolute, out var databaseUri) &&
    (databaseUri.Scheme.Equals("postgres", StringComparison.OrdinalIgnoreCase) ||
     databaseUri.Scheme.Equals("postgresql", StringComparison.OrdinalIgnoreCase)))
{
    var credentials = databaseUri.UserInfo.Split(':', 2);
    var databaseName = Uri.UnescapeDataString(databaseUri.AbsolutePath.Trim('/'));
    if (credentials.Length != 2 || string.IsNullOrWhiteSpace(databaseUri.Host) ||
        string.IsNullOrWhiteSpace(databaseName) || string.IsNullOrWhiteSpace(credentials[0]))
    {
        throw new InvalidOperationException("DATABASE_URL must include a PostgreSQL host, database name, username, and password.");
    }

    // Render's internal database URL has no sslmode parameter and does not
    // require TLS. Its optional internal TLS certificates are self-signed.
    // Render's external URL includes sslmode=require; preserve that and
    // explicitly trust the certificate as required by Npgsql 6.
    var requestedSslMode = databaseUri.Query
        .TrimStart('?')
        .Split('&', StringSplitOptions.RemoveEmptyEntries)
        .Select(parameter => parameter.Split('=', 2))
        .Where(parts => parts.Length == 2 &&
            Uri.UnescapeDataString(parts[0]).Equals("sslmode", StringComparison.OrdinalIgnoreCase))
        .Select(parts => Uri.UnescapeDataString(parts[1]))
        .FirstOrDefault();

    var sslMode = requestedSslMode?.ToLowerInvariant() switch
    {
        "disable" => Npgsql.SslMode.Disable,
        "allow" => Npgsql.SslMode.Allow,
        "prefer" => Npgsql.SslMode.Prefer,
        "require" => Npgsql.SslMode.Require,
        "verify-ca" => Npgsql.SslMode.VerifyCA,
        "verify-full" => Npgsql.SslMode.VerifyFull,
        null or "" => databaseUri.IsLoopback ? Npgsql.SslMode.Prefer : Npgsql.SslMode.Disable,
        _ => throw new InvalidOperationException("DATABASE_URL contains an unsupported sslmode value."),
    };

    var connectionBuilder = new Npgsql.NpgsqlConnectionStringBuilder
    {
        Host = databaseUri.Host,
        Port = databaseUri.IsDefaultPort ? 5432 : databaseUri.Port,
        Database = databaseName,
        Username = Uri.UnescapeDataString(credentials[0]),
        Password = Uri.UnescapeDataString(credentials[1]),
        SslMode = sslMode,
        TrustServerCertificate = sslMode == Npgsql.SslMode.Require,
    };
    databaseConnectionString = connectionBuilder.ConnectionString;
}

Roblox.Services.Database.Configure(databaseConnectionString);

// Render commonly exposes Key Value connection details as REDIS_URL.
// Keep the existing Redis setting compatible with prior deployments as a fallback.
var redisConnectionString = configuration["REDIS_URL"];
if (string.IsNullOrWhiteSpace(redisConnectionString) ||
    redisConnectionString.Equals("SET_IN_RENDER_ENVIRONMENT", StringComparison.OrdinalIgnoreCase))
{
    redisConnectionString = configuration.GetSection("Redis").Value;
}

if (string.IsNullOrWhiteSpace(redisConnectionString) ||
    redisConnectionString.Equals("SET_IN_RENDER_ENVIRONMENT", StringComparison.OrdinalIgnoreCase))
{
    throw new InvalidOperationException("Redis is not configured. Set REDIS_URL to the Render Key Value connection URL, or set the Redis configuration value.");
}

Roblox.Services.Cache.Configure(redisConnectionString);
// Config
Roblox.Configuration.CdnBaseUrl = configuration.GetSection("CdnBaseUrl").Value;
Roblox.Configuration.SupabaseUrl = configuration["SUPABASE_URL"] ?? string.Empty;
Roblox.Configuration.SupabaseServiceRoleKey = configuration["SUPABASE_SERVICE_ROLE_KEY"] ?? string.Empty;
var supabaseBucket = configuration["SUPABASE_STORAGE_BUCKET"];
Roblox.Configuration.SupabaseStorageBucket = string.IsNullOrWhiteSpace(supabaseBucket) ? "temporia-assets" : supabaseBucket.Trim();
if (string.IsNullOrWhiteSpace(Roblox.Configuration.SupabaseUrl) !=
    string.IsNullOrWhiteSpace(Roblox.Configuration.SupabaseServiceRoleKey))
{
    throw new InvalidOperationException("Set both SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to enable persistent Supabase Storage.");
}
if (!string.IsNullOrWhiteSpace(Roblox.Configuration.SupabaseUrl))
{
    Console.WriteLine("[Storage] Supabase Storage is enabled. Bucket = " + Roblox.Configuration.SupabaseStorageBucket);
}
Roblox.Configuration.AssetDirectory = configuration.GetSection("Directories:Asset").Value;
Roblox.Configuration.StorageDirectory = configuration.GetSection("Directories:Storage").Value;
Roblox.Configuration.ThumbnailsDirectory = configuration.GetSection("Directories:Thumbnails").Value;
Roblox.Configuration.GroupIconsDirectory = configuration.GetSection("Directories:GroupIcons").Value;
Roblox.Configuration.PublicDirectory = configuration.GetSection("Directories:Public").Value;
Roblox.Configuration.XmlTemplatesDirectory = configuration.GetSection("Directories:XmlTemplates").Value;
Roblox.Configuration.JsonDataDirectory = configuration.GetSection("Directories:JsonData").Value;
Roblox.Configuration.AdminBundleDirectory = configuration.GetSection("Directories:AdminBundle").Value;
Roblox.Configuration.EconomyChatBundleDirectory = configuration.GetSection("Directories:EconomyChatBundle").Value;
Roblox.Configuration.BaseUrl = configuration.GetSection("BaseUrl").Value;
Roblox.Configuration.HCaptchaPublicKey = configuration.GetSection("HCaptcha:Public").Value;
Roblox.Configuration.HCaptchaPrivateKey = configuration.GetSection("HCaptcha:Private").Value;
Roblox.Configuration.GameServerAuthorization = configuration.GetSection("GameServerAuthorization").Value;
Roblox.Configuration.BotAuthorization = configuration.GetSection("BotAuthorization").Value;
Roblox.Configuration.RccAuthorization = configuration.GetSection("RccAuthorization").Value;
Roblox.Configuration.LuaScriptsDirectory = configuration.GetSection("Directories:RCCLuaScripts").Value;
IConfiguration gameServerConfig = new ConfigurationBuilder().AddJsonFile("game-servers.json").Build();
Roblox.Configuration.GameServerIpAddresses = gameServerConfig.GetSection("GameServers").Get<IEnumerable<GameServerConfigEntry>>();
Roblox.Configuration.AssetValidationServiceUrl =
    configuration.GetSection("AssetValidation:BaseUrl").Value;
Roblox.Configuration.AssetValidationServiceAuthorization =
    configuration.GetSection("AssetValidation:Authorization").Value;
GameServerService.Configure(string.Join(Guid.NewGuid().ToString(), new int [16].Select(_ => Guid.NewGuid().ToString()))); // More TODO: If we every load balance, this will break
Roblox.Configuration.PackageShirtAssetId = long.Parse(configuration.GetSection("PackageShirtAssetId").Value);
Roblox.Configuration.PackagePantsAssetId = long.Parse(configuration.GetSection("PackagePantsAssetId").Value);
Roblox.Libraries.TwitterApi.TwitterApi.Configure(configuration.GetSection("Twitter:Bearer").Value);
// Sign up asset ids
var assetIdsStart = configuration.GetSection("SignupAssetIds").GetChildren().Select(assetIdStr => long.Parse(assetIdStr.Value));
Roblox.Configuration.SignupAssetIds = assetIdsStart;
Roblox.Configuration.SignupAvatarAssetIds =
    configuration.GetSection("SignupAvatarAssetIds").GetChildren().Select(c => long.Parse(c.Value));
#if DEBUG
Roblox.Configuration.RobloxAppPrefix = "rbxeconsimdev:";
#endif
FeatureFlags.StartUpdateFlagTask();
var ownerUserIdConfig = configuration.GetSection("OwnerUserId");
List<long> ownerUserIds = ownerUserIdConfig.Get<List<long>>();
Roblox.Website.Filters.StaffFilter.Configure(ownerUserIds);
Roblox.Website.Controllers.ThumbnailsControllerV1.StartThumbnailFixLoop();

// Add services to the container.
builder.Services.AddRazorPages();
builder.Services.AddControllers().AddJsonOptions(o =>
{
    o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    o.JsonSerializerOptions.PropertyNamingPolicy = null;
});
builder.Services.AddSignalR();
// Learn more about configuring Swagger/OpenAPI at https://aka.ms/aspnetcore/swashbuckle
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SchemaGeneratorOptions.SchemaIdSelector = type => type.ToString();
    c.OperationFilter<SwaggerFileOperationFilter>();
});

var app = builder.Build();
app.UseRouting();

var prepareResponseForCache = (StaticFileResponseContext ctx) =>
{
    const int durationInSeconds = 86400 * 365;
    ctx.Context.Response.Headers[HeaderNames.CacheControl] = "public,max-age=" + durationInSeconds;
    ctx.Context.Response.Headers.Remove(HeaderNames.LastModified);
};

// Should be public
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(Roblox.Configuration.PublicDirectory + "UnsecuredContent/"),
    RequestPath = "/UnsecuredContent",
    OnPrepareResponse = prepareResponseForCache,
});

// CdnBaseUrl is empty on dev servers
if (string.IsNullOrWhiteSpace(Roblox.Configuration.CdnBaseUrl))
{
    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = new PhysicalFileProvider(Roblox.Configuration.ThumbnailsDirectory),
        RequestPath = "/images/thumbnails",
        OnPrepareResponse = prepareResponseForCache,
    });

    app.UseStaticFiles(new StaticFileOptions
    {
        FileProvider = new PhysicalFileProvider(Roblox.Configuration.GroupIconsDirectory),
        RequestPath = "/images/groups",
        OnPrepareResponse = prepareResponseForCache,
    });
}

app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(Roblox.Configuration.PublicDirectory + "img/"),
    RequestPath = "/img",
    OnPrepareResponse = prepareResponseForCache,
});

#if FALSE
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(Roblox.Configuration.EconomyChatBundleDirectory),
    RequestPath = "/chat",
    ServeUnknownFileTypes = false,
    OnPrepareResponse = prepareResponseForCache,
});
#endif

app.UseRobloxSessionMiddleware();
app.UseRobloxPlayerCorsMiddleware(); // cors varies depending on authentication status, so it must be after session middleware

app.UseRobloxCsrfMiddleware();
app.UseApplicationGuardMiddleware();
Roblox.Website.Middleware.ApplicationGuardMiddleware.Configure(configuration.GetSection("Authorization").Value);
Roblox.Website.Middleware.CsrfMiddleware.Configure(Guid.NewGuid().ToString() + Guid.NewGuid().ToString() + Guid.NewGuid().ToString()); // TODO: This would break if we ever load balance

app.UseSwagger();
app.UseSwaggerUI();

app.UseMiddleware<FrontendProxyMiddleware>();
app.UseRobloxLoggingMiddleware();

app.UseExceptionHandler("/error");
var renderWebSocketUrl = configuration.GetSection("Render:BaseUrl").Value;
var renderAuthorization = configuration.GetSection("GameServerAuthorization").Value;
if (!string.IsNullOrWhiteSpace(renderWebSocketUrl) &&
    !string.IsNullOrWhiteSpace(renderAuthorization) &&
    !renderAuthorization.Equals("SET_IN_RENDER_ENVIRONMENT", StringComparison.OrdinalIgnoreCase))
{
    CommandHandler.Configure(renderWebSocketUrl, renderAuthorization);
}
else
{
    Console.WriteLine("[RenderHost] PC RCC WebSocket is not configured. Remote thumbnails and avatar rendering will remain unavailable until Render:BaseUrl is set.");
}
SignatureController.Setup();
SessionMiddleware.Configure(configuration.GetSection("Jwt:Sessions").Value);
app.UseTimerMiddleware(); // Must always be last

Task.Run(async () =>
{
    await Task.Delay(TimeSpan.FromSeconds(5));
    using var assets = Roblox.Services.ServiceProvider.GetOrCreate<AssetsService>();
    await assets.FixAssetImagesWithoutMetadata();
});

app.UseEndpoints(e =>
{
    e.MapHub<ChatHub>("/chat");
    e.MapControllers();
    e.MapRazorPages();
});

app.Run();
