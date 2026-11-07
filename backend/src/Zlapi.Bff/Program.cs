using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;
using Scalar.AspNetCore;
using System.Text.Json;
using System.Text.Json.Serialization;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.Endpoints;
using Zlapi.Bff.Options;
using Zlapi.Integrations;

var builder = WebApplication.CreateBuilder(args);

builder.Services
    .AddOptions<UpstreamsOptions>()
    .BindConfiguration(UpstreamsOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();
builder.Services
    .AddOptions<CacheOptions>()
    .BindConfiguration(CacheOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();
builder.Services
    .AddOptions<RateLimitsOptions>()
    .BindConfiguration(RateLimitsOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();
builder.Services
    .AddOptions<DomainOptions>()
    .BindConfiguration(DomainOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();
builder.Services
    .AddOptions<ReferenceDataOptions>()
    .BindConfiguration(ReferenceDataOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();
builder.Services
    .AddOptions<FeaturesOptions>()
    .BindConfiguration(FeaturesOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();
builder.Services
    .AddOptions<ClientOptions>()
    .BindConfiguration(ClientOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();
builder.Services
    .AddOptions<TelemetryOptions>()
    .BindConfiguration(TelemetryOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.NumberHandling = JsonNumberHandling.Strict;
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower));
});

builder.Services.AddProblemDetails(options =>
{
    options.CustomizeProblemDetails = context =>
    {
        context.ProblemDetails.Extensions["code"] = context.ProblemDetails.Status switch
        {
            StatusCodes.Status404NotFound => "request.not_found",
            StatusCodes.Status400BadRequest => "request.invalid",
            _ => "server.error"
        };
    };
});
builder.Services.AddOpenApi();
builder.Services.AddHealthChecks();
builder.Services.AddOutputCache();
builder.Services.AddHybridCache();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("analyze", context => CreateRateLimit(context, "AnalyzePerMinute"));
    options.AddPolicy("briefing", context => CreateRateLimit(context, "BriefingPerMinute"));
    options.AddPolicy("default", context => CreateRateLimit(context, "DefaultPerMinute"));
});
builder.Services.AddHttpClient<OpenMeteoClient>((services, client) =>
        ConfigureClient(client, services.GetRequiredService<IOptions<UpstreamsOptions>>().Value, "OpenMeteo"))
    .AddStandardResilienceHandler();
builder.Services.AddHttpClient<OpenRouteServiceClient>((services, client) =>
        ConfigureClient(client, services.GetRequiredService<IOptions<UpstreamsOptions>>().Value, "OpenRouteService"))
    .AddStandardResilienceHandler();
builder.Services.AddHttpClient<EffisClient>((services, client) =>
        ConfigureClient(client, services.GetRequiredService<IOptions<UpstreamsOptions>>().Value, "Effis"))
    .AddStandardResilienceHandler();
builder.Services.AddHttpClient<GbifClient>((services, client) =>
        ConfigureClient(client, services.GetRequiredService<IOptions<UpstreamsOptions>>().Value, "Gbif"))
    .AddStandardResilienceHandler();
builder.Services.AddHttpClient<UpstreamHttpClient>()
    .ConfigureHttpClient((services, client) =>
    {
        var options = services.GetRequiredService<IOptions<UpstreamsOptions>>().Value;
        client.DefaultRequestHeaders.UserAgent.ParseAdd(options.UserAgent);
    })
    .AddStandardResilienceHandler();

var telemetryOptions = builder.Configuration
    .GetSection(TelemetryOptions.SectionName)
    .Get<TelemetryOptions>() ?? new TelemetryOptions();
if (!string.IsNullOrWhiteSpace(telemetryOptions.OtlpEndpoint))
{
    builder.Services.AddOpenTelemetry()
        .ConfigureResource(resource => resource.AddService("zlapi-bff"))
        .WithTracing(tracing => tracing
            .AddAspNetCoreInstrumentation()
            .AddHttpClientInstrumentation()
            .AddOtlpExporter(options => options.Endpoint = new Uri(telemetryOptions.OtlpEndpoint)))
        .WithMetrics(metrics => metrics
            .AddAspNetCoreInstrumentation()
            .AddHttpClientInstrumentation()
            .AddOtlpExporter(options => options.Endpoint = new Uri(telemetryOptions.OtlpEndpoint)));
}

var app = builder.Build();

app.UseExceptionHandler();
app.UseStaticFiles();
app.UseOutputCache();
app.UseRateLimiter();
app.MapHealthChecks("/health");
app.MapHealthChecks("/health/ready");
app.MapGet("/api/config", (IOptions<FeaturesOptions> features, IOptions<ClientOptions> client, IOptions<DomainOptions> domain) =>
    TypedResults.Ok(new ClientConfig(
        new FeatureFlags(features.Value.Sightings, features.Value.CalibratedTimeModel),
        new ClientSettings(
            client.Value.MapStyleUrl,
            client.Value.SupportedLanguages,
            domain.Value.ForecastHorizonDays,
            domain.Value.StaleAfterHours))))
    .WithName("GetClientConfig")
    .WithTags("Config")
    .RequireRateLimiting("default")
    .CacheOutput(policy => policy.Expire(TimeSpan.FromMinutes(5)));
app.MapRoutesEndpoints();
app.MapSummitsEndpoints();
app.MapWildlifeEndpoints();
app.MapRescueEndpoints();
app.MapBriefingsEndpoints();
app.MapOpenApi();
if (app.Environment.IsDevelopment())
{
    app.MapScalarApiReference();
}

app.MapFallback(async context =>
{
    if (context.Request.Path.StartsWithSegments("/api") ||
        context.Request.Path.StartsWithSegments("/health") ||
        !HttpMethods.IsGet(context.Request.Method))
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        return;
    }

    var indexPath = Path.Combine(app.Environment.WebRootPath ?? "wwwroot", "index.html");
    if (!File.Exists(indexPath))
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        return;
    }

    context.Response.ContentType = "text/html";
    await context.Response.SendFileAsync(indexPath, context.RequestAborted);
});

app.Run();

static RateLimitPartition<string> CreateRateLimit(HttpContext context, string optionName)
{
    var options = context.RequestServices.GetRequiredService<IOptions<RateLimitsOptions>>().Value;
    var permitLimit = optionName switch
    {
        "AnalyzePerMinute" => options.AnalyzePerMinute,
        "BriefingPerMinute" => options.BriefingPerMinute,
        _ => options.DefaultPerMinute
    };
    var partitionKey = $"{context.Connection.RemoteIpAddress?.ToString() ?? "unknown"}:{optionName}";

    return RateLimitPartition.GetFixedWindowLimiter(partitionKey, _ => new FixedWindowRateLimiterOptions
    {
        PermitLimit = permitLimit,
        Window = TimeSpan.FromMinutes(1),
        QueueLimit = 0,
        AutoReplenishment = true
    });
}

static void ConfigureClient(HttpClient client, UpstreamsOptions options, string upstreamName)
{
    var upstream = upstreamName switch
    {
        "OpenMeteo" => options.OpenMeteo,
        "OpenRouteService" => options.OpenRouteService,
        "Effis" => options.Effis,
        "Gbif" => options.Gbif,
        _ => throw new ArgumentOutOfRangeException(nameof(upstreamName), upstreamName, "Unknown upstream.")
    };
    client.DefaultRequestHeaders.UserAgent.ParseAdd(options.UserAgent);
    if (!string.IsNullOrWhiteSpace(upstream.BaseUrl))
    {
        client.BaseAddress = new Uri(upstream.BaseUrl, UriKind.Absolute);
    }

    client.Timeout = TimeSpan.FromSeconds(upstream.TimeoutSeconds);
}

public partial class Program;
