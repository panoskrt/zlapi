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
/// so responses depend only on the cell (and the month, for herds), and never echo the input point (D-10).
/// Species presence comes live from GBIF records near the cell; species.json only names the species and their advice.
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
        return await SpeciesForCellAsync(cell, ct).ConfigureAwait(false);
    }

    public ServiceResult<HerdSafety> GetHerdSafety(double lat, double lon, int month)
    {
        if (Validate(lat, lon, month) is { } problem)
        {
            return problem;
        }

        return HerdForCell(SensitiveGrid.CellFor(new GeoPoint(lat, lon), domain.Value.SensitiveCellKm), month);
    }

    internal async Task<SpeciesAtCell> SpeciesForCellAsync(GridCell cell, CancellationToken ct)
    {
        // One live GBIF request per cell: records since 2000 for every listed species in the cell and its 8 neighbours.
        Dictionary<long, int>? counts = null;
        try
        {
            counts = await cache.TrackedAsync(
                "gbif",
                string.Create(CultureInfo.InvariantCulture, $"gbif:area:{cell.Id}:{cell.SizeKm}"),
                async token => new Dictionary<long, int>(
                    await gbif.CountsAsync(data.Species.Select(s => s.GbifTaxonKey).ToList(), SensitiveGrid.Neighbourhood(cell), token).ConfigureAwait(false)),
                new HybridCacheEntryOptions { Expiration = TimeSpan.FromDays(cacheOptions.Value.WildlifeDays) },
                cancellationToken: ct).ConfigureAwait(false);
        }
        catch (Exception ex) when (Upstream.IsFailure(ex, ct))
        {
            // Without GBIF there is no presence information: list nothing and say so.
        }

        var records = data.Species.ToDictionary(s => s.Id, s => counts?.GetValueOrDefault(s.GbifTaxonKey) ?? 0, StringComparer.Ordinal);
        var ranked = WildlifePresence.Rank(data.Species.Select(s =>
        {
            var score = WildlifePresence.Score(records[s.Id]);
            return new PresenceResult(s.Id, score, WildlifePresence.Classify(score), s.Risk);
        }));
        var byId = data.Species.ToDictionary(s => s.Id, StringComparer.Ordinal);

        return new SpeciesAtCell
        {
            Cell = Mapping.ToDto(cell),
            Species = ranked.Select(r =>
            {
                var s = byId[r.SpeciesId];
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
                    GbifRecordsNearby = records[s.Id],
                };
            }).ToList(),
            Meta = Sources.Meta(data.Manifest.DataUpdatedAt, [Sources.ReferenceData, Sources.Gbif], counts is null ? ["gbif.unavailable"] : [], data.SpeciesProvisional),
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
