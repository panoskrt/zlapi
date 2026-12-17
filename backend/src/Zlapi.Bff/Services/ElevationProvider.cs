using System.Globalization;
using Microsoft.Extensions.Caching.Hybrid;
using Microsoft.Extensions.Options;
using Zlapi.Bff.Options;
using Zlapi.Domain.Geo;
using Zlapi.Domain.Routes;
using Zlapi.Integrations.MetNorway;
using Zlapi.Integrations.OpenMeteo;

namespace Zlapi.Bff.Services;

public enum ElevationSource
{
    OpenMeteo,

    /// <summary>MET Norway (yr) point altitudes: a coarse terrain model, sparse points interpolated.</summary>
    MetNorway,
}

public sealed record ElevationResult(IReadOnlyList<double> Values, ElevationSource Source);

/// <summary>
/// DEM elevations: Open-Meteo's elevation API, then MET Norway (yr) when Open-Meteo fails for any reason
/// (HTTP 429 / daily limit and its cooldown, a spent local budget, 5xx, timeouts, an open circuit).
/// MET answers one point per request, so a route gets at most <see cref="MaxFallbackPoints"/> lookups,
/// smoothed over MET's grid cells and interpolated in between (<see cref="SparseProfile.FromGrid"/>). Only Open-Meteo profiles are cached under the
/// route's key, so the next request tries Open-Meteo again; MET points are cached one by one.
/// </summary>
public sealed class ElevationProvider(
    OpenMeteoClient openMeteo,
    MetNorwayClient metNorway,
    HybridCache cache,
    IOptions<CacheOptions> cacheOptions)
{
    /// <summary>MET lookups per route at most (about one every 175 m on a 7 km route).</summary>
    public const int MaxFallbackPoints = 40;

    /// <summary>Parallel MET requests per profile (MET allows 20 requests/s per application).</summary>
    public const int FallbackConcurrency = 4;

    /// <summary>Elevations for <paramref name="points"/>; <paramref name="key"/> names the profile in the cache.</summary>
    public async Task<ElevationResult> GetAsync(string key, IReadOnlyList<GeoPoint> points, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(points);
        var options = new HybridCacheEntryOptions { Expiration = TimeSpan.FromHours(cacheOptions.Value.ElevationHours) };
        try
        {
            var values = await cache.TrackedAsync(
                "elevation",
                key,
                async token => (await openMeteo.GetElevationsAsync(points, token).ConfigureAwait(false)).ToArray(),
                options,
                cancellationToken: ct).ConfigureAwait(false);
            return new ElevationResult(values, ElevationSource.OpenMeteo);
        }
        catch (Exception ex) when (Upstream.IsFailure(ex, ct))
        {
            try
            {
                var indices = SparseProfile.PickIndices(points.Count, MaxFallbackPoints);
                var known = new double[indices.Count];
                await Parallel.ForEachAsync(
                    Enumerable.Range(0, indices.Count),
                    new ParallelOptions { MaxDegreeOfParallelism = FallbackConcurrency, CancellationToken = ct },
                    async (i, token) => known[i] = await MetAltitudeAsync(points[indices[i]], options, token).ConfigureAwait(false)).ConfigureAwait(false);
                return new ElevationResult(SparseProfile.FromGrid(points.Count, indices, known), ElevationSource.MetNorway);
            }
            catch (Exception metEx) when (Upstream.IsFailure(metEx, ct))
            {
                // Report the primary upstream's failure (e.g. Open-Meteo's quota), not the fallback's.
                System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(ex).Throw();
                throw;
            }
        }
    }

    private async Task<double> MetAltitudeAsync(GeoPoint p, HybridCacheEntryOptions options, CancellationToken ct)
    {
        var (lat, lon) = (Math.Round(p.Lat, 4), Math.Round(p.Lon, 4));
        return await cache.TrackedAsync(
            "elevation-metno",
            string.Create(CultureInfo.InvariantCulture, $"met-alt:{lat:F4}:{lon:F4}"),
            async token => await metNorway.GetAltitudeAsync(lat, lon, token).ConfigureAwait(false),
            options,
            cancellationToken: ct).ConfigureAwait(false);
    }
}
