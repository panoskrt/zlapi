using System.Globalization;
using Microsoft.Extensions.Options;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.Errors;
using Zlapi.Bff.Options;
using Zlapi.Domain.Geo;
using Zlapi.Domain.Weather;
using Zlapi.ReferenceData;

namespace Zlapi.Bff.Services;

/// <summary>Domain-level outcome of a window evaluation, reused by the briefing.</summary>
internal sealed record WindowOutcome(SummitWindow Dto, SummitEvaluation? Evaluation, FireDangerLevel Fire, ForecastEntry? Forecast);

public sealed class SummitService(
    ReferenceDataStore data,
    ForecastProvider forecasts,
    ClimatologyProvider climatology,
    FireService fire,
    AthensClock clock,
    TimeProvider time,
    IOptions<DomainOptions> domain) : ISummitService
{
    public static readonly TimeOnly SummitWindowStart = new(8, 0);
    public static readonly TimeOnly SummitWindowEnd = new(16, 0);

    public ServiceResult<SummitList> List(string? q, string? bbox, bool? featured)
    {
        (double, double, double, double)? box = null;
        if (!string.IsNullOrWhiteSpace(bbox))
        {
            var parts = bbox.Split(',');
            if (parts.Length != 4 || !parts.All(p => double.TryParse(p, NumberStyles.Float, CultureInfo.InvariantCulture, out _)))
            {
                return ApiProblem.Invalid("bbox must be minLon,minLat,maxLon,maxLat.");
            }

            var v = parts.Select(p => double.Parse(p, CultureInfo.InvariantCulture)).ToArray();
            if (v[0] >= v[2] || v[1] >= v[3])
            {
                return ApiProblem.Invalid("bbox min values must be smaller than max values.");
            }

            box = (v[0], v[1], v[2], v[3]);
        }

        if (q is { Length: > 100 })
        {
            return ApiProblem.Invalid("q is too long.");
        }

        var items = data.SearchSummits(q, box, featured).Select(Mapping.ToRef).ToList();
        return new SummitList { Items = items, Meta = Sources.Meta(data.Manifest.DataUpdatedAt, [Sources.Osm, Sources.ReferenceData]) };
    }

    public ServiceResult<SummitDetail> Get(string id) =>
        data.FindSummit(id) is { } s
            ? new SummitDetail { Summit = Mapping.ToRef(s), Meta = Sources.Meta(data.Manifest.DataUpdatedAt, [Sources.Osm, Sources.ReferenceData]) }
            : ApiProblem.NotFound($"Summit '{id}' not found.");

    public async Task<ServiceResult<SummitWindow>> GetWindowAsync(string id, DateOnly date, CancellationToken ct)
    {
        if (data.FindSummit(id) is not { } summit)
        {
            return ApiProblem.NotFound($"Summit '{id}' not found.");
        }

        if (date < clock.Today)
        {
            return ApiProblem.Invalid("date must be today or later.");
        }

        var outcome = await EvaluateAsync(summit, summit.Point, summit.AltM, date, AthensClock.At(date, SummitWindowStart), AthensClock.At(date, SummitWindowEnd), ct).ConfigureAwait(false);
        return outcome.Problem is not null ? outcome.Problem : outcome.Outcome!.Dto;
    }

    /// <summary>Evaluates the window [from, to] (inclusive hours) at a point; used by the summit page and the briefing.</summary>
    internal async Task<(WindowOutcome? Outcome, ApiProblem? Problem)> EvaluateAsync(
        Summit? summit, GeoPoint point, int altM, DateOnly date, DateTimeOffset from, DateTimeOffset to, CancellationToken ct, SummitRef? asRef = null)
    {
        var summitRef = asRef ?? Mapping.ToRef(summit!);
        if (ForecastRules.BeyondHorizon(clock.Today, date, domain.Value.ForecastHorizonDays))
        {
            return (await ClimatologyAsync(summitRef, point, altM, date, ct).ConfigureAwait(false), null);
        }

        ForecastEntry entry;
        bool fallback;
        try
        {
            (entry, fallback) = await forecasts.GetAsync(point.Lat, point.Lon, altM, ct).ConfigureAwait(false);
        }
        catch (Exception ex) when (Upstream.IsFailure(ex, ct))
        {
            return (null, Upstream.ToProblem(ex, "OpenMeteo"));
        }

        var hours = entry.Hours.Where(h => h.Time >= from && h.Time <= to).OrderBy(h => h.Time).ToList();
        if (hours.Count == 0)
        {
            return (await ClimatologyAsync(summitRef, point, altM, date, ct).ConfigureAwait(false), null);
        }

        var (level, fireWarnings) = await fire.GetLevelAsync(point.Lat, point.Lon, date, ct).ConfigureAwait(false);
        var eval = SummitScoring.Evaluate(hours, altM, level, data.Scoring);
        var stale = ForecastRules.IsStale(time.GetUtcNow(), entry.FetchedAt, domain.Value.StaleAfterHours);
        var warnings = new List<string>(eval.Warnings);
        warnings.AddRange(fireWarnings);
        if (stale)
        {
            warnings.Add("forecast.stale");
        }

        if (entry.Source == ForecastSource.MetNorway)
        {
            warnings.Add("forecast.reduced_detail");
        }

        _ = fallback; // a fallback copy is only "stale" once it is older than StaleAfterHours (§11.4)

        var dto = new SummitWindow
        {
            Summit = summitRef,
            Date = date,
            Kind = WindowKind.Forecast,
            Score = eval.Score,
            Verdict = Mapping.ToDto(eval.Verdict),
            Headline = eval.Headline,
            Factors = eval.Factors.Select(f => new Factor
            {
                Code = Enum.Parse<FactorCode>(Pascal(f.Code)),
                Value = f.Value,
                Unit = f.Unit,
                Status = f.Status switch { FactorStatus.Ok => Status.Ok, FactorStatus.Caution => Status.Caution, FactorStatus.Bad => Status.Bad, _ => Status.Unknown },
                Penalty = f.Penalty,
            }).ToList(),
            Hourly = eval.Hours.Select(h => new HourlyPoint
            {
                Time = h.Time,
                TempC = h.TempC,
                WindChillC = h.WindChillC,
                WindKmh = h.WindKmh,
                GustKmh = h.GustKmh,
                PrecipMm = h.PrecipMm,
                StormPct = h.StormPct,
            }).ToList(),
            BestWindow = eval.BestWindow is { } bw ? new TimeWindow { Start = bw.Start, End = bw.End } : null,
            Climatology = null,
            ForecastIssuedAt = AthensClock.ToLocal(entry.FetchedAt),
            Stale = stale,
            Meta = Sources.Meta(entry.FetchedAt, [entry.Attribution, Sources.Effis, Sources.ReferenceData], warnings, provisional: true),
        };
        return (new WindowOutcome(dto, eval, level, entry), null);
    }

    /// <summary>Beyond the forecast: the seasonal outlook from live archive data, or an empty outlook when it fails.</summary>
    private async Task<WindowOutcome> ClimatologyAsync(SummitRef summitRef, GeoPoint point, int altM, DateOnly date, CancellationToken ct)
    {
        ClimatologyEntry? clim = null;
        try
        {
            clim = await climatology.GetAsync(point.Lat, point.Lon, altM, date, ct).ConfigureAwait(false);
        }
        catch (Exception ex) when (Upstream.IsFailure(ex, ct))
        {
            // Degrade: the window still answers, with no outlook and a warning (§7.2).
        }

        var dto = new SummitWindow
        {
            Summit = summitRef,
            Date = date,
            Kind = WindowKind.Climatology,
            Score = null,
            Verdict = Verdict.Unknown,
            Headline = SummitScoring.Headline([], null, climatology: true, data.Scoring.Headlines),
            Factors = [],
            Hourly = [],
            BestWindow = null,
            Climatology = clim is { } c ? new ClimatologySummary { TempMaxC = c.TempMaxC, WindMaxKmh = c.WindMaxKmh } : null,
            ForecastIssuedAt = null,
            Stale = false,
            Meta = Sources.Meta(clim?.FetchedAt ?? time.GetUtcNow(), [Sources.OpenMeteo], clim is null ? ["climatology.unavailable"] : [], provisional: true),
        };
        return new WindowOutcome(dto, null, FireDangerLevel.Unavailable, null);
    }

    private static string Pascal(string snake) =>
        string.Concat(snake.Split('_').Select(p => char.ToUpperInvariant(p[0]) + p[1..]));
}

/// <summary>Fire danger (EFFIS). Failures and missing values degrade to <c>unavailable</c> (§7.2).</summary>
public sealed class FireService(
    Integrations.Effis.EffisClient effis,
    Microsoft.Extensions.Caching.Hybrid.HybridCache cache,
    TimeProvider time,
    IOptions<CacheOptions> cacheOptions) : IFireService
{
    public async Task<ServiceResult<FireDanger>> GetAsync(double lat, double lon, DateOnly date, CancellationToken ct)
    {
        if (!GreeceBounds.Contains(new GeoPoint(lat, lon)))
        {
            return ApiProblem.Invalid("lat/lon must be inside Greece.");
        }

        var (level, fwi, warnings) = await GetCoreAsync(lat, lon, date, ct).ConfigureAwait(false);
        return new FireDanger { Level = Mapping.ToDto(level), Fwi = fwi, Meta = Sources.Meta(time.GetUtcNow(), [Sources.Effis], warnings) };
    }

    internal async Task<(FireDangerLevel Level, IReadOnlyList<string> Warnings)> GetLevelAsync(double lat, double lon, DateOnly date, CancellationToken ct)
    {
        var (level, _, warnings) = await GetCoreAsync(lat, lon, date, ct).ConfigureAwait(false);
        return (level, warnings);
    }

    private async Task<(FireDangerLevel Level, double? Fwi, IReadOnlyList<string> Warnings)> GetCoreAsync(double lat, double lon, DateOnly date, CancellationToken ct)
    {
        try
        {
            var r = await cache.TrackedAsync(
"fire",
                string.Create(CultureInfo.InvariantCulture, $"fire:{lat:F2}:{lon:F2}:{date:yyyy-MM-dd}"),
                async token =>
                {
                    var (l, f) = await effis.GetAsync(lat, lon, date, token).ConfigureAwait(false);
                    return new FireCacheEntry(l, f);
                },
                new Microsoft.Extensions.Caching.Hybrid.HybridCacheEntryOptions { Expiration = TimeSpan.FromMinutes(cacheOptions.Value.FireMinutes) },
                cancellationToken: ct).ConfigureAwait(false);
            return (r.Level, r.Fwi, r.Level == FireDangerLevel.Unavailable ? ["fire.unavailable"] : []);
        }
        catch (Exception ex) when (Upstream.IsFailure(ex, ct))
        {
            return (FireDangerLevel.Unavailable, null, ["fire.unavailable"]);
        }
    }

    public sealed record FireCacheEntry(FireDangerLevel Level, double? Fwi);
}
