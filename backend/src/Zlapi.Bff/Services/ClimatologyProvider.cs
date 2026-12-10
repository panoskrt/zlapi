using System.Globalization;
using Microsoft.Extensions.Caching.Hybrid;
using Microsoft.Extensions.Options;
using Zlapi.Domain.Weather;
using Zlapi.Integrations.OpenMeteo;

namespace Zlapi.Bff.Services;

/// <summary>Seasonal outlook for one place and calendar date, computed from live archive data.</summary>
public sealed record ClimatologyEntry(DateTimeOffset FetchedAt, IReadOnlyList<double> TempMaxC, IReadOnlyList<double> WindMaxKmh);

/// <summary>
/// Reads the Open-Meteo archive live: one small request per year (the date ±7 days, 2005–2024, at the given
/// elevation), then p10/p50/p90 (§11.5). Nothing is precomputed or written to disk; the result is kept in memory for
/// <c>Cache:ClimatologyDays</c> because past years' values do not change. Any failed year fails the whole outlook
/// (a partial sample would skew the percentiles); the caller degrades to <c>climatology.unavailable</c>.
/// </summary>
public sealed class ClimatologyProvider(
    OpenMeteoArchiveClient archive,
    HybridCache cache,
    TimeProvider time,
    IOptions<Options.CacheOptions> cacheOptions)
{
    /// <summary>Concurrent archive requests per outlook; Open-Meteo allows 600 a minute per IP.</summary>
    private const int Parallelism = 4;

    public async Task<ClimatologyEntry> GetAsync(double lat, double lon, double altM, DateOnly date, CancellationToken ct)
    {
        var key = string.Create(CultureInfo.InvariantCulture, $"clim:{lat:F4}:{lon:F4}:{altM:F0}:{date:MM-dd}");
        var ttl = TimeSpan.FromDays(cacheOptions.Value.ClimatologyDays);
        return await cache.TrackedAsync(
            "climatology",
            key,
            token => new ValueTask<ClimatologyEntry>(FetchAsync(lat, lon, altM, date, token)),
            new HybridCacheEntryOptions { Expiration = ttl, LocalCacheExpiration = ttl },
            cancellationToken: ct).ConfigureAwait(false);
    }

    private async Task<ClimatologyEntry> FetchAsync(double lat, double lon, double altM, DateOnly date, CancellationToken ct)
    {
        var temps = new List<double>();
        var winds = new List<double>();
        var gate = new object();
        await Parallel.ForEachAsync(
            ClimatologyRules.Windows(date),
            new ParallelOptions { MaxDegreeOfParallelism = Parallelism, CancellationToken = ct },
            async (w, token) =>
            {
                var d = await archive.GetDailyMaximaAsync(lat, lon, altM, w.Start, w.End, token).ConfigureAwait(false);
                lock (gate)
                {
                    temps.AddRange(d.TempMaxC);
                    winds.AddRange(d.WindMaxKmh);
                }
            }).ConfigureAwait(false);

        var t = ClimatologyRules.Percentiles(temps) ?? throw new HttpRequestException("Open-Meteo archive returned no temperatures.");
        var wind = ClimatologyRules.Percentiles(winds) ?? throw new HttpRequestException("Open-Meteo archive returned no wind values.");
        return new ClimatologyEntry(time.GetUtcNow(), t, wind);
    }
}
