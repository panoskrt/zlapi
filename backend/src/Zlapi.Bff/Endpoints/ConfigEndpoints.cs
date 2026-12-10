using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Options;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.Options;

namespace Zlapi.Bff.Endpoints;

public static class ConfigEndpoints
{
    public static IEndpointRouteBuilder MapConfigEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/config").WithTags("Config");

        group.MapGet("/", GetConfig)
            .WithName("getConfig")
            .WithSummary("Runtime configuration for the web client.");

        return app;
    }

    internal static Ok<ClientConfig> GetConfig(
        IOptions<FeaturesOptions> features,
        IOptions<ClientOptions> client,
        IOptions<DomainOptions> domain) =>
        TypedResults.Ok(new ClientConfig
        {
            Features = new ClientFeatures
            {
                CalibratedTimeModel = features.Value.CalibratedTimeModel,
                OfflineMapDownload = features.Value.OfflineMapDownload,
            },
            Client = new ClientSettings
            {
                MapStyleUrl = client.Value.MapStyleUrl,
                SupportedLanguages = client.Value.SupportedLanguages,
                ForecastHorizonDays = domain.Value.ForecastHorizonDays,
                StaleAfterHours = domain.Value.StaleAfterHours,
            },
        });
}
