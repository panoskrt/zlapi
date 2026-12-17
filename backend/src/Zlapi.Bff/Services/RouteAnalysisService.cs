using System.Globalization;
using Microsoft.Extensions.Caching.Hybrid;
using Microsoft.Extensions.Options;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.Errors;
using Zlapi.Bff.Options;
using Zlapi.Domain.Geo;
using Zlapi.Domain.Routes;
using Zlapi.Integrations.OpenMeteo;
using Zlapi.Integrations.OpenRouteService;
using Zlapi.ReferenceData;

namespace Zlapi.Bff.Services;

public static class RouteProblemCodes
{
    public const string Malformed = "route.malformed";
    public const string TooLarge = "route.too_large";
    public const string TooShort = "route.too_short";
    public const string OutOfArea = "route.out_of_area";
    public const string TooLong = "route.too_long";
    public const string NoRoute = "route.no_route";
}

/// <summary>Route analysis (§11.1–§11.3): validate → prepare → DEM elevations (cached by routeKey) → metrics.</summary>
public sealed class RouteAnalysisService(
    ElevationProvider elevationProvider,
    OpenRouteServiceClient ors,
    HybridCache cache,
    ReferenceDataStore data,
    TimeProvider time,
    IOptions<DomainOptions> domain,
    IOptions<CacheOptions> cacheOptions,
    IOptions<FeaturesOptions> features) : IRouteAnalysisService
{
    public async Task<ServiceResult<RouteAnalysis>> AnalyzeAsync(AnalyzeRouteRequest request, CancellationToken ct)
    {
        var a = await AnalyzeCoreAsync(request, ct).ConfigureAwait(false);
        return a.Problem is not null ? a.Problem : ToDto(a.Result!, a.ViaOrs, a.Elevation);
    }

    /// <summary>Domain result for reuse by the briefing and suggested routes.</summary>
    internal async Task<RouteOutcome> AnalyzeCoreAsync(AnalyzeRouteRequest request, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(request);
        var hasPolyline = !string.IsNullOrEmpty(request.Polyline);
        var hasWaypoints = request.From is not null || request.To is not null;
        if (hasPolyline == hasWaypoints || (hasWaypoints && (request.From is null || request.To is null)))
        {
            return new(null, ApiProblem.Invalid("Send either 'polyline' or both 'from' and 'to'."), false);
        }

        IReadOnlyList<GeoPoint>? points = null;
        if (hasWaypoints)
        {
            var from = new GeoPoint(request.From!.Lat, request.From.Lon);
            var to = new GeoPoint(request.To!.Lat, request.To.Lon);
            if (!GreeceBounds.Contains(from) || !GreeceBounds.Contains(to))
            {
                return new(null, Problem(RouteError.OutOfArea), false);
            }

            try
            {
                points = await cache.TrackedAsync(
                    "routing",
                    string.Create(CultureInfo.InvariantCulture, $"ors:{from.Lat:F5}:{from.Lon:F5}:{to.Lat:F5}:{to.Lon:F5}"),
                    async token => (await ors.RouteAsync(from, to, token).ConfigureAwait(false)).ToList(),
                    new HybridCacheEntryOptions { Expiration = TimeSpan.FromHours(cacheOptions.Value.RoutingHours) },
                    cancellationToken: ct).ConfigureAwait(false);
            }
            catch (RouteNotFoundException ex)
            {
                return new(null, new ApiProblem(StatusCodes.Status422UnprocessableEntity, RouteProblemCodes.NoRoute, "No route found", ex.Message), true);
            }
            catch (Exception ex) when (Upstream.IsFailure(ex, ct))
            {
                return new(null, Upstream.ToProblem(ex, "OpenRouteService"), true);
            }
        }
        else if (request.Polyline!.Length > domain.Value.MaxUploadBytes)
        {
            return new(null, Problem(RouteError.TooLarge), false);
        }

        var (prepared, error) = points is null ? RoutePreparation.Prepare(request.Polyline!) : RoutePreparation.Prepare(points);
        if (error != RouteError.None)
        {
            return new(null, Problem(error), hasWaypoints);
        }

        var key = RouteAnalyzer.RouteKey(Polyline.Encode(prepared!.Simplified));
        ElevationResult elevations;
        try
        {
            elevations = await elevationProvider.GetAsync("elev:" + key, prepared.Samples, ct).ConfigureAwait(false);
        }
        catch (Exception ex) when (Upstream.IsFailure(ex, ct))
        {
            return new(null, Upstream.ToProblem(ex, "OpenMeteo"), hasWaypoints);
        }

        CalibratedModel? calibrated = features.Value.CalibratedTimeModel ? new CalibratedModel(data.Scoring.TimeModelA, data.Scoring.TimeModelB) : null;
        return new(RouteAnalyzer.Analyze(prepared, elevations.Values, data.Grades, calibrated), null, hasWaypoints, elevations.Source);
    }

    internal RouteAnalysis ToDto(RouteResult r, bool viaOrs, ElevationSource elevation = ElevationSource.OpenMeteo)
    {
        var rough = elevation == ElevationSource.MetNorway;
        List<Source> sources = [Sources.Osm, rough ? Sources.MetNorway : Sources.OpenMeteo];
        if (viaOrs)
        {
            sources.Add(Sources.Ors);
        }

        return new RouteAnalysis
        {
            RouteKey = r.RouteKey,
            Polyline = r.Polyline,
            InputPoints = r.InputPoints,
            SimplifiedPoints = r.SimplifiedPoints,
            DistanceKm = r.DistanceKm,
            AscentM = r.AscentM,
            DescentM = r.DescentM,
            MinAltM = r.MinAltM,
            MaxAltM = r.MaxAltM,
            Profile = r.Profile.Select(p => new ProfilePoint { Km = p.Km, AltM = p.AltM, GradePct = p.GradePct }).ToList(),
            Time = new RouteTime
            {
                NaismithMin = r.Time.NaismithMin,
                ToblerMin = r.Time.ToblerMin,
                CalibratedMin = r.Time.CalibratedMin,
                RangeMin = [r.Time.RangeMinLow, r.Time.RangeMinHigh],
            },
            Steepness = r.Steepness.Select(s => new SteepnessShare { Band = Band(s.Band), SharePct = s.SharePct }).ToList(),
            Segments = r.Segments.Select(s => new BandSegment { FromKm = s.FromKm, ToKm = s.ToKm, Band = Band(s.Band) }).ToList(),
            Exposed = r.Exposed.Select(e => new ExposedSection
            {
                FromKm = e.FromKm,
                ToKm = e.ToKm,
                Reason = e.Kind == ExposureKind.Steep ? ExposureReason.Steep : ExposureReason.SustainedSteep,
                Severity = e.Level == ExposureLevel.High ? ExposureSeverity.High : ExposureSeverity.Caution,
            }).ToList(),
            Grade = new Grade { Code = Enum.Parse<GradeCode>(r.GradeCode), Reasons = r.GradeReasons },
            Meta = Sources.Meta(time.GetUtcNow(), sources, rough ? [RoughElevationWarning] : [], provisional: true),
        };
    }

    /// <summary>The profile comes from MET Norway's coarse terrain model: ascent, time, steepness and grade are rough.</summary>
    public const string RoughElevationWarning = "elevation.reduced_detail";

    internal static ApiProblem Problem(RouteError e) => e switch
    {
        RouteError.TooLarge => new(StatusCodes.Status413PayloadTooLarge, RouteProblemCodes.TooLarge, "Route too large", "The route exceeds 2 MB or 50,000 points."),
        RouteError.TooShort => new(StatusCodes.Status422UnprocessableEntity, RouteProblemCodes.TooShort, "Route too short", "A route needs at least two distinct points."),
        RouteError.OutOfArea => new(StatusCodes.Status422UnprocessableEntity, RouteProblemCodes.OutOfArea, "Route outside Greece", "At least one point is outside the supported area."),
        RouteError.TooLong => new(StatusCodes.Status422UnprocessableEntity, RouteProblemCodes.TooLong, "Route too long", "Routes are limited to about 50 km."),
        _ => new(StatusCodes.Status400BadRequest, RouteProblemCodes.Malformed, "Malformed polyline", "The polyline could not be decoded."),
    };

    private static Dtos.Band Band(SteepnessBand b) => b switch
    {
        SteepnessBand.Lt10 => Dtos.Band.Lt10,
        SteepnessBand.From10To25 => Dtos.Band.From10To25,
        SteepnessBand.From25To40 => Dtos.Band.From25To40,
        _ => Dtos.Band.Gt40,
    };
}

/// <summary>A route analysis outcome: the result or a problem, whether ORS routed it, and where elevations came from.</summary>
internal sealed record RouteOutcome(RouteResult? Result, ApiProblem? Problem, bool ViaOrs, ElevationSource Elevation = ElevationSource.OpenMeteo);
