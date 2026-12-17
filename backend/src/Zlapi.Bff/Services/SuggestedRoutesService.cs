using Zlapi.Bff.Dtos;
using Zlapi.Bff.Errors;
using Zlapi.Domain.Routes;
using Zlapi.ReferenceData;

namespace Zlapi.Bff.Services;

public static class SuggestedRouteWarnings
{
    /// <summary>No road access point lies within reach of the summit.</summary>
    public const string NoRoadhead = "routes.no_roadhead";

    /// <summary>Starts exist, but no path to the summit was found from any of them.</summary>
    public const string NoneFound = "routes.none_found";

    /// <summary>Routing or elevation failed for some starts; the rest are listed.</summary>
    public const string Partial = "routes.partial";

    /// <summary>Routing or elevation failed for every start.</summary>
    public const string Unavailable = "routes.unavailable";
}

/// <summary>
/// Suggested ascents for a summit: up to three road access points from different sides
/// (<see cref="ApproachSelection"/>), each routed on OSM paths and analysed like an uploaded route.
/// Upstream failures degrade to fewer (or no) routes with a warning, never an error (§7.2).
/// </summary>
public sealed class SuggestedRoutesService(
    ReferenceDataStore data,
    RouteAnalysisService routes,
    TimeProvider time) : ISuggestedRoutesService
{
    public async Task<ServiceResult<SuggestedRouteList>> GetAsync(string id, CancellationToken ct)
    {
        if (data.FindSummit(id) is not { } summit)
        {
            return ApiProblem.NotFound($"Summit '{id}' not found.");
        }

        var nearby = data.Within(PointKind.Roadhead, summit.Point, ApproachSelection.MaxStraightKm * 1000);
        var byId = nearby.ToDictionary(p => p.Id, StringComparer.Ordinal);
        var approaches = ApproachSelection.Select(summit.Point, nearby.Select(p => new ApproachCandidate(p.Id, p.Point, SourceOf(p))));

        var results = await Task.WhenAll(approaches.Select(async a =>
        {
            var request = new AnalyzeRouteRequest
            {
                From = new LatLon { Lat = a.Start.Point.Lat, Lon = a.Start.Point.Lon },
                To = new LatLon { Lat = summit.Lat, Lon = summit.Lon },
            };
            var o = await routes.AnalyzeCoreAsync(request, ct).ConfigureAwait(false);
            return (Approach: a, o.Result, o.Elevation, UpstreamFailed: o.Problem is { Status: >= 500 });
        })).ConfigureAwait(false);

        var items = results
            .Where(r => r.Result is not null)
            .Select(r => new SuggestedRoute
            {
                Start = ToStart(byId[r.Approach.Start.Id], r.Approach.Start.Source),
                ApproachBearingDeg = (int)Math.Round(r.Approach.BearingDeg) % 360,
                Analysis = routes.ToDto(r.Result!, viaOrs: true, r.Elevation),
            })
            .OrderBy(r => r.Analysis.Time.RangeMin[0])
            .ThenBy(r => r.Analysis.DistanceKm)
            .ToList();

        var failed = results.Count(r => r.UpstreamFailed);
        IReadOnlyList<string> warnings = approaches.Count == 0 ? [SuggestedRouteWarnings.NoRoadhead]
            : failed == results.Length ? [SuggestedRouteWarnings.Unavailable]
            : failed > 0 ? [SuggestedRouteWarnings.Partial]
            : items.Count == 0 ? [SuggestedRouteWarnings.NoneFound]
            : [];
        List<Source> sources = [Sources.Osm, Sources.Ors, Sources.OpenMeteo, Sources.ReferenceData];
        if (results.Any(r => r.Result is not null && r.Elevation == ElevationSource.MetNorway))
        {
            warnings = [.. warnings, RouteAnalysisService.RoughElevationWarning];
            sources.Insert(3, Sources.MetNorway);
        }

        return new SuggestedRouteList
        {
            Summit = Mapping.ToRef(summit),
            Items = items,
            Meta = Sources.Meta(time.GetUtcNow(), sources, warnings, provisional: true),
        };
    }

    private static ApproachSource SourceOf(RefPoint p) => p.Source switch
    {
        "trailhead" => ApproachSource.Trailhead,
        "parking" => ApproachSource.Parking,
        _ => ApproachSource.Settlement,
    };

    private static RouteStartPoint ToStart(RefPoint p, ApproachSource source) => new()
    {
        Id = p.Id,
        Names = Mapping.L(p.Names),
        Source = source switch
        {
            ApproachSource.Trailhead => RoadheadSource.Trailhead,
            ApproachSource.Parking => RoadheadSource.Parking,
            _ => RoadheadSource.Settlement,
        },
        Lat = p.Lat,
        Lon = p.Lon,
        AltM = p.AltM,
    };
}
