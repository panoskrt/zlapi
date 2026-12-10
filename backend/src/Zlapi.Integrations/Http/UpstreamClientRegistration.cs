using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Http.Resilience;

namespace Zlapi.Integrations.Http;

/// <summary>Names of the upstream HttpClients. Typed clients in later tasks attach to these with <c>AddTypedClient</c>.</summary>
public static class UpstreamNames
{
    public const string OpenMeteo = "OpenMeteo";
    public const string OpenMeteoArchive = "OpenMeteoArchive";
    public const string OpenRouteService = "OpenRouteService";
    public const string Effis = "Effis";
    public const string Gbif = "Gbif";
    public const string MetNorway = "MetNorway";

    public static IReadOnlyList<string> All { get; } = [OpenMeteo, OpenMeteoArchive, OpenRouteService, Effis, Gbif, MetNorway];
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
            // A 429, a spent budget or a 429 cooldown won't clear within the retry delays (Open-Meteo's daily limit
            // sends Retry-After of several hours, which the retry would otherwise wait on until the total timeout):
            // fail at once. UpstreamBudgetHandler records the cooldown from Retry-After.
            o.Retry.ShouldHandle = args => ValueTask.FromResult(
                args.Outcome.Exception is not UpstreamBudgetExceededException
                && args.Outcome.Result?.StatusCode != System.Net.HttpStatusCode.TooManyRequests
                && HttpClientResiliencePredicates.IsTransient(args.Outcome));
        });

        builder.AddHttpMessageHandler(sp =>
            new UpstreamBudgetHandler(name, settings(sp).DailyBudget, sp.GetRequiredService<UpstreamBudgetTracker>()));

        return builder;
    }
}
