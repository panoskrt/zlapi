using System.Collections.Concurrent;
using System.Globalization;
using Microsoft.Extensions.Caching.Hybrid;
using Polly.CircuitBreaker;
using Polly.Timeout;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.Errors;
using Zlapi.Domain.Weather;
using Zlapi.Integrations.Http;
using Zlapi.Integrations.MetNorway;
using Zlapi.Integrations.OpenMeteo;
using Zlapi.Integrations.OpenRouteService;
using Zlapi.ReferenceData;

namespace Zlapi.Bff.Services;

/// <summary>Attribution for every upstream and dataset (§7.2: show sources wherever upstream data is displayed).</summary>
public static class Sources
{
    public static readonly Source Osm = new() { Name = "OpenStreetMap contributors", Url = "https://www.openstreetmap.org/copyright", Licence = "ODbL-1.0" };
    public static readonly Source OpenMeteo = new() { Name = "Open-Meteo", Url = "https://open-meteo.com/", Licence = "CC-BY-4.0" };
    public static readonly Source Ors = new() { Name = "openrouteservice", Url = "https://openrouteservice.org/", Licence = "CC-BY-4.0" };
    public static readonly Source Effis = new() { Name = "EFFIS / Copernicus EMS", Url = "https://forest-fire.emergency.copernicus.eu/", Licence = "CC-BY-4.0" };
    public static readonly Source MetNorway = new() { Name = "MET Norway", Url = "https://api.met.no/", Licence = "CC-BY-4.0" };
    public static readonly Source Gbif = new() { Name = "GBIF.org", Url = "https://www.gbif.org/", Licence = "CC-BY-4.0" };
    public static readonly Source ReferenceData = new() { Name = "zlAPI reference data", Url = "https://example.invalid/zlapi/data", Licence = "CC-BY-4.0" };

    public static Meta Meta(DateTimeOffset updatedAt, IEnumerable<Source> sources, IEnumerable<string>? warnings = null, bool provisional = false)
    {
        var list = sources.DistinctBy(s => s.Name).ToList();
        return new Meta
        {
            DataUpdatedAt = updatedAt,
            Sources = list,
            Attribution = string.Join(" · ", list.Select(s => "© " + s.Name)),
            Warnings = (warnings ?? []).Distinct(StringComparer.Ordinal).ToList(),
            Provisional = provisional,
        };
    }
}

/// <summary>Classifies upstream failures. Callers degrade the section (§7.2) or return a 503 ProblemDetails.</summary>
public static class Upstream
{
    public static bool IsFailure(Exception ex, CancellationToken requestToken) => ex switch
    {
        HttpRequestException or TimeoutRejectedException or BrokenCircuitException or UpstreamBudgetExceededException
            or UpstreamNotConfiguredException or System.Text.Json.JsonException => true,
        OperationCanceledException => !requestToken.IsCancellationRequested,
        _ => false,
    };

    public static ApiProblem ToProblem(Exception ex, string upstream) => ex switch
    {
        UpstreamBudgetExceededException => ApiProblem.QuotaExhausted(upstream, Describe(ex, upstream)),
        UpstreamNotConfiguredException => ApiProblem.NotConfigured(upstream, Describe(ex, upstream)),
        _ => ApiProblem.Unavailable(upstream, Describe(ex, upstream)),
    };

    /// <summary>What exactly failed, for the ProblemDetails <c>detail</c> shown to the user. Never includes coordinates.</summary>
    public static string Describe(Exception ex, string upstream) => ex switch
    {
        UpstreamNotConfiguredException when upstream == "OpenRouteService" =>
            "OpenRouteService: no API key is configured on the server (setting Upstreams__OpenRouteService__ApiKey). Routing between two points needs a free key from openrouteservice.org.",
        UpstreamNotConfiguredException => $"{upstream}: the server is missing the configuration for this service.",
        UpstreamBudgetExceededException => $"{upstream}: this server's daily request budget for the service is used up, or the service asked it to slow down (HTTP 429).",
        TimeoutRejectedException => $"{upstream}: no answer within the time limit.",
        BrokenCircuitException => $"{upstream}: failed several times in a row; the server pauses calls for a short while.",
        HttpRequestException { StatusCode: { } s } h when h.Message.Contains("HTTP", StringComparison.Ordinal) => h.Message,
        HttpRequestException { StatusCode: { } s } => string.Create(CultureInfo.InvariantCulture, $"{upstream}: answered HTTP {(int)s} {s}."),
        HttpRequestException h => $"{upstream}: {h.Message}",
        System.Text.Json.JsonException => $"{upstream}: returned an answer the server could not read.",
        OperationCanceledException => $"{upstream}: no answer within the time limit.",
        _ => $"{upstream}: {ex.GetType().Name}.",
    };
}

public static class Mapping
{
    public static LocalizedText L(Text t) => new() { El = t.El, En = t.En };

    public static Verdict ToDto(WeatherVerdict v) => v switch
    {
        WeatherVerdict.Go => Verdict.Go,
        WeatherVerdict.Caution => Verdict.Caution,
        WeatherVerdict.NoGo => Verdict.NoGo,
        _ => Verdict.Unknown,
    };

    public static FireLevel ToDto(FireDangerLevel l) => l switch
    {
        FireDangerLevel.VeryLow => FireLevel.VeryLow,
        FireDangerLevel.Low => FireLevel.Low,
        FireDangerLevel.Moderate => FireLevel.Moderate,
        FireDangerLevel.High => FireLevel.High,
        FireDangerLevel.VeryHigh => FireLevel.VeryHigh,
        FireDangerLevel.Extreme => FireLevel.Extreme,
        _ => FireLevel.Unavailable,
    };

    public static SummitRef ToRef(Summit s) => new()
    {
        Id = s.Id,
        Names = L(s.Names),
        AltM = s.AltM,
        Lat = Math.Round(s.Lat, 5),
        Lon = Math.Round(s.Lon, 5),
        Region = L(s.Region),
        Featured = s.Featured,
    };

    public static GeoJsonPolygon Polygon(IReadOnlyList<Domain.Geo.GeoPoint> ring) => new()
    {
        Type = "Polygon",
        Coordinates = [ring.Select(p => (IReadOnlyList<double>)[p.Lon, p.Lat]).ToList()],
    };

    public static Cell ToDto(Domain.Geo.GridCell c) => new() { Id = c.Id, SizeKm = c.SizeKm, Polygon = Polygon(c.Ring) };
}

/// <summary>Serializable forecast cache entry.</summary>
/// <summary>Which upstream produced a forecast. MET Norway is the reduced-detail fallback.</summary>
public enum ForecastSource
{
    OpenMeteo,
    MetNorway,
}

public sealed record ForecastEntry(DateTimeOffset FetchedAt, IReadOnlyList<HourlyWeather> Hours, IReadOnlyList<SunDay> Sun, ForecastSource Source = ForecastSource.OpenMeteo)
{
    /// <summary>Attribution for the forecast's upstream.</summary>
    public Source Attribution => Source == ForecastSource.MetNorway ? Sources.MetNorway : Sources.OpenMeteo;

    public (DateTimeOffset Sunrise, DateTimeOffset Sunset)? SunOn(DateOnly date) =>
        Sun.FirstOrDefault(s => s.Date == date) is { } d ? (d.Sunrise, d.Sunset) : null;
}

public sealed record SunDay(DateOnly Date, DateTimeOffset Sunrise, DateTimeOffset Sunset);

/// <summary>
/// Forecasts cached for <c>Cache:ForecastMinutes</c>; the last good copy is kept in memory for 24 h. When Open-Meteo
/// fails for any reason (HTTP 429 / daily limit or its local cooldown, a spent local budget, 5xx, a timeout, an open
/// circuit, an unreadable answer): a last good copy still within <c>Domain:StaleAfterHours</c> is served first;
/// otherwise MET Norway's reduced-detail forecast (cached the same way); otherwise an older last good copy (marked
/// stale by age). Open-Meteo gets at most one attempt timeout (<c>Upstreams:OpenMeteo:TimeoutSeconds</c>) in all,
/// retries included, so a slow Open-Meteo leaves time for the fallback inside the briefing's window-section timeout.
/// No runtime files or external cache (D-03).
/// </summary>
public sealed class ForecastProvider(
    OpenMeteoClient client,
    MetNorwayClient metNorway,
    HybridCache cache,
    TimeProvider time,
    LastGoodForecasts lastGood,
    Microsoft.Extensions.Options.IOptions<Options.CacheOptions> cacheOptions,
    Microsoft.Extensions.Options.IOptions<Options.DomainOptions> domainOptions,
    Microsoft.Extensions.Options.IOptions<Options.UpstreamsOptions> upstreams)
{
    private static readonly TimeSpan LastGoodTtl = TimeSpan.FromHours(24);
    private readonly ConcurrentDictionary<string, ForecastEntry> _lastGood = lastGood.Entries;

    public async Task<(ForecastEntry Entry, bool FromFallback)> GetAsync(double lat, double lon, double altM, CancellationToken ct)
    {
        var key = string.Create(CultureInfo.InvariantCulture, $"fc:{lat:F4}:{lon:F4}:{altM:F0}");
        var options = new HybridCacheEntryOptions
        {
            Expiration = TimeSpan.FromMinutes(cacheOptions.Value.ForecastMinutes),
            LocalCacheExpiration = TimeSpan.FromMinutes(cacheOptions.Value.ForecastMinutes),
        };
        // Linked to the request: a timeout here is an Open-Meteo failure (falls back); a client abort is not.
        using var primary = CancellationTokenSource.CreateLinkedTokenSource(ct);
        primary.CancelAfter(TimeSpan.FromSeconds(upstreams.Value.OpenMeteo.TimeoutSeconds));
        try
        {
            var entry = await cache.TrackedAsync(
                "forecast",
                key,
                async token =>
                {
                    var f = await client.GetForecastAsync(lat, lon, altM, token).ConfigureAwait(false);
                    return new ForecastEntry(time.GetUtcNow(), f.Hours, Sun(f));
                },
                options,
                cancellationToken: primary.Token).ConfigureAwait(false);
            _lastGood[key] = entry;
            Prune();
            return (entry, false);
        }
        catch (Exception ex) when (Upstream.IsFailure(ex, ct))
        {
            var age = _lastGood.TryGetValue(key, out var last) ? time.GetUtcNow() - last.FetchedAt : TimeSpan.MaxValue;
            if (age < TimeSpan.FromHours(domainOptions.Value.StaleAfterHours))
            {
                return (last!, true);
            }

            try
            {
                var met = await cache.TrackedAsync(
                    "forecast-metno",
                    "met" + key,
                    async token =>
                    {
                        var f = await metNorway.GetForecastAsync(lat, lon, altM, token).ConfigureAwait(false);
                        return new ForecastEntry(time.GetUtcNow(), f.Hours, Sun(f), ForecastSource.MetNorway);
                    },
                    options,
                    cancellationToken: ct).ConfigureAwait(false);
                return (met, true);
            }
            catch (Exception metEx) when (Upstream.IsFailure(metEx, ct))
            {
                if (age < LastGoodTtl)
                {
                    return (last!, true);
                }

                // Report the primary upstream's failure (e.g. Open-Meteo's quota), not the fallback's.
                System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(ex).Throw();
                throw;
            }
        }
    }

    private static List<SunDay> Sun(Forecast f) => f.Sun.Select(kv => new SunDay(kv.Key, kv.Value.Sunrise, kv.Value.Sunset)).ToList();

    private void Prune()
    {
        var now = time.GetUtcNow();
        foreach (var (k, v) in _lastGood)
        {
            if (now - v.FetchedAt > LastGoodTtl)
            {
                _lastGood.TryRemove(k, out _);
            }
        }
    }
}

/// <summary>Singleton in-memory store of last good forecasts (bounded by a 24 h TTL).</summary>
public sealed class LastGoodForecasts
{
    public ConcurrentDictionary<string, ForecastEntry> Entries { get; } = new(StringComparer.Ordinal);
}

/// <summary>Local time helpers (Europe/Athens, §5.1).</summary>
public sealed class AthensClock(TimeProvider time)
{
    public static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById("Europe/Athens");

    public DateTimeOffset Now => TimeZoneInfo.ConvertTime(time.GetUtcNow(), Zone);

    public DateOnly Today => DateOnly.FromDateTime(Now.DateTime);

    public static DateTimeOffset At(DateOnly date, TimeOnly t)
    {
        var wall = date.ToDateTime(t);
        return new DateTimeOffset(wall, Zone.GetUtcOffset(wall));
    }

    public static DateTimeOffset ToLocal(DateTimeOffset instant) => TimeZoneInfo.ConvertTime(instant, Zone);
}

/// <summary>HybridCache lookups that record hit/miss metrics (a miss = the factory ran).</summary>
public static class TrackedCache
{
    public static async ValueTask<T> TrackedAsync<T>(
        this HybridCache cache,
        string area,
        string key,
        Func<CancellationToken, ValueTask<T>> factory,
        HybridCacheEntryOptions options,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(cache);
        var miss = false;
        var value = await cache.GetOrCreateAsync(
            key,
            token =>
            {
                miss = true;
                return factory(token);
            },
            options,
            cancellationToken: cancellationToken).ConfigureAwait(false);
        Hosting.ZlapiMetrics.CacheResult(area, hit: !miss);
        return value;
    }
}
