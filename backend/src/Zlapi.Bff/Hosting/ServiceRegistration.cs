using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.Options;
using Zlapi.Bff.Errors;
using Zlapi.Bff.Options;
using Zlapi.Bff.Services;
using Zlapi.Integrations.Effis;
using Zlapi.Integrations.Gbif;
using Zlapi.Integrations.Http;
using Zlapi.Integrations.MetNorway;
using Zlapi.Integrations.OpenMeteo;
using Zlapi.Integrations.OpenRouteService;
using Zlapi.ReferenceData;

namespace Zlapi.Bff.Hosting;

public static class ServiceRegistration
{
    /// <summary>Typed upstream clients, reference data and the application services.</summary>
    public static IServiceCollection AddZlapiServices(this IServiceCollection services)
    {
        services.AddHttpClient<OpenMeteoClient>(UpstreamNames.OpenMeteo);
        services.AddHttpClient<OpenMeteoArchiveClient>(UpstreamNames.OpenMeteoArchive);
        services.AddHttpClient<OpenRouteServiceClient>(UpstreamNames.OpenRouteService);
        services.AddHttpClient<EffisClient>(UpstreamNames.Effis);
        services.AddHttpClient<GbifClient>(UpstreamNames.Gbif);
        services.AddHttpClient<MetNorwayClient>(UpstreamNames.MetNorway);
        services.AddTransient(sp =>
        {
            var ors = sp.GetRequiredService<IOptions<UpstreamsOptions>>().Value.OpenRouteService;
            return new OrsSettings(ors.Profile, ors.ApiKey);
        });

        services.AddSingleton(sp =>
        {
            var env = sp.GetRequiredService<IHostEnvironment>();
            var path = sp.GetRequiredService<IOptions<ReferenceDataOptions>>().Value.Path;
            return ReferenceDataLoader.Load(Path.IsPathRooted(path) ? path : Path.Combine(env.ContentRootPath, path));
        });

        services.AddSingleton<AthensClock>();
        services.AddSingleton<LastGoodForecasts>();
        services.AddTransient<ForecastProvider>();
        services.AddTransient<ElevationProvider>();
        services.AddTransient<ClimatologyProvider>();
        services.AddTransient<FireService>();
        services.AddTransient<SummitService>();
        services.AddTransient<WildlifeService>();
        services.AddTransient<RescueService>();
        services.AddTransient<RouteAnalysisService>();
        services.AddTransient<BriefingService>();
        services.AddTransient<SuggestedRoutesService>();
        services.AddTransient<IFireService>(sp => sp.GetRequiredService<FireService>());
        services.AddTransient<ISummitService>(sp => sp.GetRequiredService<SummitService>());
        services.AddTransient<IWildlifeService>(sp => sp.GetRequiredService<WildlifeService>());
        services.AddTransient<IRescueService>(sp => sp.GetRequiredService<RescueService>());
        services.AddTransient<IRouteAnalysisService>(sp => sp.GetRequiredService<RouteAnalysisService>());
        services.AddTransient<IBriefingService>(sp => sp.GetRequiredService<BriefingService>());
        services.AddTransient<ISuggestedRoutesService>(sp => sp.GetRequiredService<SuggestedRoutesService>());
        return services;
    }

    /// <summary>Rejects oversized bodies on the upload endpoints with 413 <c>route.too_large</c> before model binding.</summary>
    public static IApplicationBuilder UseBodyLimits(this IApplicationBuilder app) =>
        app.Use(async (ctx, next) =>
        {
            if (HttpMethods.IsPost(ctx.Request.Method) && ctx.Request.Path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase))
            {
                var limit = ctx.RequestServices.GetRequiredService<IOptions<DomainOptions>>().Value.MaxUploadBytes;
                if (ctx.Features.Get<Microsoft.AspNetCore.Http.Features.IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } f)
                {
                    f.MaxRequestBodySize = limit;
                }

                if (ctx.Request.ContentLength > limit)
                {
                    await RouteAnalysisService.Problem(Domain.Routes.RouteError.TooLarge).ToResult().ExecuteAsync(ctx).ConfigureAwait(false);
                    return;
                }
            }

            await next(ctx).ConfigureAwait(false);
        });
}

/// <summary>Ready once the reference data has loaded (it is loaded eagerly at startup).</summary>
internal sealed class ReferenceDataHealthCheck(ReferenceDataStore store) : IHealthCheck
{
    public Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken cancellationToken = default) =>
        Task.FromResult(store.Summits.Count > 0
            ? HealthCheckResult.Healthy($"{store.Summits.Count} summits, {store.Points.Count} points")
            : HealthCheckResult.Unhealthy("No summits loaded."));
}
