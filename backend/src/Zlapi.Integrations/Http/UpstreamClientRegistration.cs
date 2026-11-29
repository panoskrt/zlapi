using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Http.Resilience;

namespace Zlapi.Integrations.Http;

/// <summary>Names of the upstream HttpClients. Typed clients in later tasks attach to these with <c>AddTypedClient</c>.</summary>
public static class UpstreamNames
{
    public const string OpenMeteo = "OpenMeteo";
    public const string OpenRouteService = "OpenRouteService";
    public const string Effis = "Effis";
    public const string Gbif = "Gbif";

    public static IReadOnlyList<string> All { get; } = [OpenMeteo, OpenRouteService, Effis, Gbif];
}

/// <summary>Settings for one upstream client, independent of the BFF's options classes.</summary>
public sealed record UpstreamClientSettings(Uri? BaseAddress, string UserAgent, int TimeoutSeconds, int DailyBudget);

public static class UpstreamClientRegistration
{
    /// <summary>
    /// Registers a named upstream HttpClient: base address, User-Agent, the standard resilience handler
    /// (attempt timeout = <see cref="UpstreamClientSettings.TimeoutSeconds"/>), then the budget handler innermost.
    /// Settings are resolved from the container when the client is built, so configuration overrides always apply.
    /// </summary>
    public static IHttpClientBuilder AddUpstreamClient(
        this IServiceCollection services, string name, Func<IServiceProvider, UpstreamClientSettings> settings)
    {
        ArgumentException.ThrowIfNullOrEmpty(name);
        ArgumentNullException.ThrowIfNull(settings);

        var builder = services.AddHttpClient(name, (sp, client) =>
        {
            var s = settings(sp);
            if (s.BaseAddress is not null)
            {
                client.BaseAddress = s.BaseAddress;
            }

            client.DefaultRequestHeaders.UserAgent.Clear();
            client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", s.UserAgent);
            // Timeouts are owned by the resilience pipeline.
            client.Timeout = Timeout.InfiniteTimeSpan;
        });

        builder.AddStandardResilienceHandler().Configure((o, sp) =>
        {
            var attempt = TimeSpan.FromSeconds(settings(sp).TimeoutSeconds);
            o.AttemptTimeout.Timeout = attempt;
            o.TotalRequestTimeout.Timeout = attempt * 3;
            var sampling = attempt * 2;
            o.CircuitBreaker.SamplingDuration = sampling > TimeSpan.FromSeconds(30) ? sampling : TimeSpan.FromSeconds(30);
        });

        builder.AddHttpMessageHandler(sp =>
            new UpstreamBudgetHandler(name, settings(sp).DailyBudget, sp.GetRequiredService<UpstreamBudgetTracker>()));

        return builder;
    }
}
