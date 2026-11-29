using System.Globalization;
using Microsoft.Extensions.Caching.Hybrid;
using Microsoft.Extensions.Options;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.Errors;
using Zlapi.Bff.Options;
using Zlapi.Domain.Geo;
using Zlapi.Domain.Wildlife;
using Zlapi.Integrations.Gbif;
using Zlapi.ReferenceData;

namespace Zlapi.Bff.Services;

/// <summary>
/// Wildlife presence and herd safety (§11.6–§11.7). Everything is computed for the generalized cell (its centre),
/// so responses depend only on cell, month and altitude band, and never echo the input point (D-10).
/// </summary>
public sealed class WildlifeService(
    ReferenceDataStore data,
    GbifClient gbif,
    HybridCache cache,
    IOptions<DomainOptions> domain,
    IOptions<CacheOptions> cacheOptions) : IWildlifeService
{
    public async Task<ServiceResult<SpeciesAtCell>> GetSpeciesAsync(double lat, double lon, int? altM, int month, CancellationToken ct)
    {
        if (Validate(lat, lon, month) is { } problem)
        {
            return problem;
        }

        if (altM is < -50 or > 3000)
        {
            return ApiProblem.Invalid("alt must be between -50 and 3000 m.");
        }

        var cell = SensitiveGrid.CellFor(new GeoPoint(lat, lon), domain.Value.SensitiveCellKm);
        return await SpeciesForCellAsync(cell, altM, month, withGbif: true, ct).ConfigureAwait(false);
    }

    public ServiceResult<HerdSafety> GetHerdSafety(double lat, double lon, int month)
    {
        if (Validate(lat, lon, month) is { } problem)
        {
            return problem;
        }

        return HerdForCell(SensitiveGrid.CellFor(new GeoPoint(lat, lon), domain.Value.SensitiveCellKm), month);
    }

    internal async Task<SpeciesAtCell> SpeciesForCellAsync(GridCell cell, int? altM, int month, bool withGbif, CancellationToken ct)
    {
        var center = cell.Center;
        var gbifFailed = false;

        // GBIF counts are fetched in parallel, only for species that can be present at all.
        var perSpecies = await Task.WhenAll(data.Species.Select(async s =>
        {
            var inRegion = ReferenceDataStore.InRegion(s, center);
            var baseScore = WildlifePresence.Score(s.Model, inRegion, altM, month, null);
            int? records = null;
            if (withGbif && baseScore > 0 && s.GbifTaxonKey is { } taxon)
            {
                try
                {
                    records = await cache.TrackedAsync(
"gbif",
                        string.Create(CultureInfo.InvariantCulture, $"gbif:{cell.Id}:{cell.SizeKm}:{taxon}"),
                        async token => await gbif.CountAsync(taxon, cell.Ring, token).ConfigureAwait(false),
                        new HybridCacheEntryOptions { Expiration = TimeSpan.FromDays(cacheOptions.Value.WildlifeDays) },
                        cancellationToken: ct).ConfigureAwait(false);
                }
                catch (Exception ex) when (Upstream.IsFailure(ex, ct))
                {
                    gbifFailed = true;
                }
            }

            var score = WildlifePresence.Score(s.Model, inRegion, altM, month, records);
            return (Species: s, Result: new PresenceResult(s.Id, score, WildlifePresence.Classify(score), s.Risk), Records: records);
        })).ConfigureAwait(false);
        var results = perSpecies.ToList();
        List<string> warnings = gbifFailed ? ["gbif.unavailable"] : [];

        var ranked = WildlifePresence.Rank(results.Select(r => r.Result));
        var byId = results.ToDictionary(r => r.Species.Id, StringComparer.Ordinal);
        List<Source> sources = [Sources.ReferenceData];
        if (withGbif)
        {
            sources.Add(Sources.Gbif);
        }

        return new SpeciesAtCell
        {
            Cell = Mapping.ToDto(cell),
            Species = ranked.Select(r =>
            {
                var (s, _, records) = byId[r.SpeciesId];
                return new SpeciesPresence
                {
                    Id = s.Id,
                    ScientificName = s.ScientificName,
                    Names = Mapping.L(s.Names),
                    Presence = r.Class switch { PresenceClass.Possible => Presence.Possible, PresenceClass.Likely => Presence.Likely, _ => Presence.VeryLikely },
                    PresenceScore = r.Score,
                    Risk = Enum.Parse<SpeciesRisk>(string.Concat(s.Risk.Split('_').Select(p => char.ToUpperInvariant(p[0]) + p[1..]))),
                    Guidance = s.Guidance.Select(Mapping.L).ToList(),
                    Protection = s.Protection,
                    GbifRecordsInCell = records,
                };
            }).ToList(),
            Meta = Sources.Meta(data.Manifest.DataUpdatedAt, sources, warnings, data.SpeciesProvisional),
        };
    }

    internal HerdSafety HerdForCell(GridCell cell, int month)
    {
        var zone = data.HerdZoneAt(cell.Center);
        return new HerdSafety
        {
            Cell = Mapping.ToDto(cell),
            HerdZone = zone is null
                ? null
                : new HerdZone
                {
                    Active = WildlifePresence.InSeason(month, zone.FromMonth, zone.ToMonth),
                    Risk = zone.Risk switch { "high" => RiskLevel.High, "moderate" => RiskLevel.Moderate, _ => RiskLevel.Low },
                    Season = new MonthRange { FromMonth = zone.FromMonth, ToMonth = zone.ToMonth },
                    Confidence = zone.Confidence switch { "high" => Confidence.High, "medium" => Confidence.Medium, _ => Confidence.Low },
                },
            Guidance = (zone?.Guidance ?? data.DefaultHerdGuidance).Select(Mapping.L).ToList(),
            Meta = Sources.Meta(data.Manifest.DataUpdatedAt, [Sources.ReferenceData], provisional: true),
        };
    }

    private static ApiProblem? Validate(double lat, double lon, int month) =>
        !GreeceBounds.Contains(new GeoPoint(lat, lon)) ? ApiProblem.Invalid("lat/lon must be inside Greece.")
        : month is < 1 or > 12 ? ApiProblem.Invalid("month must be 1–12.")
        : null;
}
