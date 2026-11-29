using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.Extensions.Options;
using OpenTelemetry;
using OpenTelemetry.Metrics;
using OpenTelemetry.Trace;
using Scalar.AspNetCore;
using Zlapi.Bff.Endpoints;
using Zlapi.Bff.Errors;
using Zlapi.Bff.Hosting;
using Zlapi.Bff.Options;
using Zlapi.Integrations.Http;

var builder = WebApplication.CreateBuilder(args);

// Request URLs carry coordinates; keep framework request/HttpClient logs out of Information (§7.1: no precise coordinates in logs).
builder.Logging.AddFilter("System.Net.Http.HttpClient", LogLevel.Warning);
builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics", LogLevel.Warning);
builder.Logging.AddFilter("Microsoft.AspNetCore.HttpLogging", LogLevel.Warning);
builder.Logging.AddFilter("Polly", LogLevel.Warning);

// ── Options: one class per §12.1 section, validated on start ────────────────
builder.Services.AddValidatedOptions<UpstreamsOptions>(UpstreamsOptions.Section);
builder.Services.AddValidatedOptions<CacheOptions>(CacheOptions.Section);
builder.Services.AddValidatedOptions<RateLimitsOptions>(RateLimitsOptions.Section);
builder.Services.AddValidatedOptions<DomainOptions>(DomainOptions.Section);
builder.Services.AddValidatedOptions<ReferenceDataOptions>(ReferenceDataOptions.Section);
builder.Services.AddValidatedOptions<FeaturesOptions>(FeaturesOptions.Section);
builder.Services.AddValidatedOptions<ClientOptions>(ClientOptions.Section);
builder.Services.AddValidatedOptions<TelemetryOptions>(TelemetryOptions.Section);
builder.Services.AddValidatedOptions<BriefingOptions>(BriefingOptions.Section);

builder.Services.AddSingleton(TimeProvider.System);

// Numbers are numbers: no "integer | string" in the contract or the generated TS client.
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.NumberHandling = JsonNumberHandling.Strict);

// ── Errors: RFC 9457 ProblemDetails with a `code` extension ─────────────────
builder.Services.AddProblemDetails(o => o.CustomizeProblemDetails = ProblemCodes.Customize);
builder.Services.AddExceptionHandler<UpstreamExceptionHandler>();

// ── OpenAPI (build-time generation to contracts/openapi.json, D-09) ─────────
builder.Services.AddOpenApi(o => o.AddSchemaTransformer((schema, context, _) =>
{
    // Every problem response carries a machine-readable `code` (§5.2); declare it for generated clients.
    if (context.JsonTypeInfo.Type == typeof(Microsoft.AspNetCore.Mvc.ProblemDetails))
    {
        schema.Properties ??= new Dictionary<string, Microsoft.OpenApi.IOpenApiSchema>();
        schema.Properties["code"] = new Microsoft.OpenApi.OpenApiSchema { Type = Microsoft.OpenApi.JsonSchemaType.String };
    }

    return Task.CompletedTask;
}));

// ── Caching, rate limits, health ────────────────────────────────────────────
builder.Services.AddHybridCache();
builder.Services.AddOutputCache();
builder.Services.AddZlapiRateLimiting();
builder.Services.AddHealthChecks()
    .AddCheck<ReferenceDataHealthCheck>("reference-data", tags: ["ready"]);

// ── Upstream HttpClients: resilience + User-Agent + daily budget (§12.3) ────
builder.Services.AddSingleton<UpstreamBudgetTracker>();
foreach (var name in UpstreamNames.All)
{
    builder.Services.AddUpstreamClient(name, sp => sp.GetRequiredService<IOptions<UpstreamsOptions>>().Value.ClientSettings(name));
}

builder.Services.AddZlapiServices();

// ── OpenTelemetry (OTLP exporter only when configured) ──────────────────────
var otel = builder.Services.AddOpenTelemetry()
    .WithTracing(t => t.AddAspNetCoreInstrumentation().AddHttpClientInstrumentation())
    .WithMetrics(m => m.AddAspNetCoreInstrumentation().AddHttpClientInstrumentation()
        .AddMeter(ZlapiMetrics.MeterName, UpstreamMetrics.MeterName, "Microsoft.AspNetCore.RateLimiting"));
var otlpEndpoint = builder.Configuration[$"{TelemetryOptions.Section}:{nameof(TelemetryOptions.OtlpEndpoint)}"];
if (!string.IsNullOrWhiteSpace(otlpEndpoint))
{
    otel.UseOtlpExporter(OpenTelemetry.Exporter.OtlpExportProtocol.Grpc, new Uri(otlpEndpoint));
}

var app = builder.Build();

// Load reference data eagerly so a missing or invalid /data fails startup, not the first request.
// Skipped when the build-time OpenAPI generator (GetDocument.Insider) hosts the app: it only needs endpoint metadata.
if (System.Reflection.Assembly.GetEntryAssembly()?.GetName().Name != "GetDocument.Insider")
{
    _ = app.Services.GetRequiredService<Zlapi.ReferenceData.ReferenceDataStore>();
}

app.UseSecurityHeaders(app.Environment);
app.UseExceptionHandler();
app.UseStatusCodePages();

app.UseDefaultFiles();
// Basemap (D-07): PMTiles archives are read with HTTP range requests; glyphs are protobuf.
var contentTypes = new Microsoft.AspNetCore.StaticFiles.FileExtensionContentTypeProvider();
contentTypes.Mappings[".pmtiles"] = "application/vnd.pmtiles";
contentTypes.Mappings[".pbf"] = "application/x-protobuf";
contentTypes.Mappings[".webmanifest"] = "application/manifest+json";
app.UseStaticFiles(new StaticFileOptions { ContentTypeProvider = contentTypes });

app.UseBodyLimits();
app.UseRateLimiter();
app.UseOutputCache();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.MapScalarApiReference();
}

app.MapHealthChecks("/health", new HealthCheckOptions { Predicate = _ => false });
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = c => c.Tags.Contains("ready") });

app.MapConfigEndpoints();
app.MapRoutesEndpoints();
app.MapSummitsEndpoints();
app.MapSafetyEndpoints();
app.MapRescueEndpoints();
app.MapBriefingsEndpoints();

// Unknown /api paths are a ProblemDetails 404, never the SPA shell.
app.MapFallback("/api/{**path}", () => TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Not found"))
    .ExcludeFromDescription();

// SPA fallback: client-side routes (no file extension) get index.html.
app.MapFallbackToFile("index.html");

await app.RunAsync();

/// <summary>Entry point; public so WebApplicationFactory can reference it.</summary>
public partial class Program
{
    protected Program()
    {
    }
}

internal static class OptionsRegistration
{
    public static OptionsBuilder<T> AddValidatedOptions<T>(this IServiceCollection services, string section)
        where T : class =>
        services.AddOptions<T>()
            .BindConfiguration(section)
            .ValidateDataAnnotations()
            .ValidateOnStart();
}
