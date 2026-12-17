using System.Globalization;
using Microsoft.Extensions.Options;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.Errors;
using Zlapi.Bff.Options;
using Zlapi.Domain.Briefing;
using Zlapi.Domain.Geo;
using Zlapi.Domain.Routes;
using Zlapi.Domain.Weather;
using Zlapi.Domain.Wildlife;
using Zlapi.ReferenceData;

namespace Zlapi.Bff.Services;

/// <summary>
/// Trip briefing (§11.9): route analysis first (its failure fails the request), then window, fire,
/// wildlife/safety and rescue in parallel, each with its own timeout; any other failure degrades only its section.
/// </summary>
public sealed class BriefingService(
    RouteAnalysisService routes,
    SummitService summits,
    FireService fire,
    WildlifeService wildlife,
    RescueService rescue,
    ReferenceDataStore data,
    AthensClock clock,
    TimeProvider time,
    IOptions<DomainOptions> domain,
    IOptions<BriefingOptions> options) : IBriefingService
{
    private const double RefugeMaxDistanceM = 300;

    private sealed record WildlifeSection(IReadOnlyList<SpeciesAtCell> Species, IReadOnlyList<HerdSafety> Herds);

    public async Task<ServiceResult<Briefing>> CreateAsync(BriefingRequest request, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (!TimeOnly.TryParseExact(request.StartTime, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var startTime))
        {
            return ApiProblem.Invalid("startTime must be HH:mm.");
        }

        if (request.Date < clock.Today)
        {
            return ApiProblem.Invalid("date must be today or later.");
        }

        Summit? summit = null;
        if (!string.IsNullOrEmpty(request.SummitId) && (summit = data.FindSummit(request.SummitId)) is null)
        {
            return ApiProblem.NotFound($"Summit '{request.SummitId}' not found.");
        }

        var (route, problem, viaOrs, elevation) = await routes.AnalyzeCoreAsync(new AnalyzeRouteRequest { Polyline = request.Polyline }, ct).ConfigureAwait(false);
        if (problem is not null)
        {
            return problem;
        }

        var r = route!;
        var start = AthensClock.At(request.Date, startTime);
        var highest = r.HighestPoint;
        var summitArrival = start.AddMinutes(r.MinutesAt(r.HighestKm));
        var month = request.Date.Month;

        var windowTask = Section(options.Value.WindowTimeoutSeconds, token => WindowAsync(r, summit, request.Date, summitArrival, token), ct);
        var fireTask = Section(options.Value.FireTimeoutSeconds, token => FireAsync(highest, request.Date, token), ct);
        var wildlifeTask = Section(options.Value.WildlifeTimeoutSeconds, token => WildlifeAsync(r, month, token), ct);
        var rescueTask = Section(options.Value.RescueTimeoutSeconds, token => Task.FromResult(rescue.Build(highest, r.MaxAltM, time.GetUtcNow(), [], usedElevation: false)), ct);
        await Task.WhenAll(windowTask, fireTask, wildlifeTask, rescueTask).ConfigureAwait(false);
        ct.ThrowIfCancellationRequested();

        var window = windowTask.Result;
        var fireResult = fireTask.Result;
        var wild = wildlifeTask.Result;
        var rescueResult = rescueTask.Result;

        // Sections.
        var windowHealth = window is null ? SectionHealth.Unavailable
            : window.Dto.Kind == WindowKind.Climatology || window.Dto.Meta.Warnings.Any(w => w.StartsWith("factor.unknown", StringComparison.Ordinal) || w is "forecast.stale" or "forecast.reduced_detail")
                ? SectionHealth.Degraded : SectionHealth.Ok;
        var fireHealth = fireResult is null ? SectionHealth.Unavailable : fireResult.Level == FireLevel.Unavailable ? SectionHealth.Degraded : SectionHealth.Ok;
        var wildHealth = wild is null ? SectionHealth.Unavailable : wild.Species.Any(s => s.Meta.Warnings.Count > 0) ? SectionHealth.Degraded : SectionHealth.Ok;
        var rescueHealth = rescueResult is null ? SectionHealth.Unavailable : SectionHealth.Ok;

        // Schedule.
        var warnings = new List<string>();
        var schedule = new List<ScheduleItem> { new() { Time = start, Code = ScheduleCode.Start, Km = 0 } };
        if (data.NearestRefugeAlong(r.Samples, RefugeMaxDistanceM) is { } refuge && refuge.Index < r.HighestIndex)
        {
            var km = r.SampleKm[refuge.Index];
            schedule.Add(new ScheduleItem { Time = start.AddMinutes(Math.Round(r.MinutesAt(km))), Code = ScheduleCode.Refuge, Km = Math.Round(km, 1) });
        }

        schedule.Add(new ScheduleItem { Time = summitArrival.AddSeconds(-summitArrival.Second), Code = ScheduleCode.HighestPoint, Km = Math.Round(r.HighestKm, 1) });

        var sun = SolarCalculator.SunTimes(request.Date, highest.Lat, highest.Lon);
        DateTimeOffset? sunset = sun is { } s ? AthensClock.ToLocal(s.Sunset) : null;
        var descentMin = r.CumulativeMin[^1] - r.MinutesAt(r.HighestKm);
        var turnaround = BriefingRules.Turnaround(window?.Evaluation?.FirstBadHour, sunset, descentMin);
        var beforeSummit = BriefingRules.TurnaroundBeforeSummitArrival(turnaround, summitArrival);
        if (turnaround is { } t)
        {
            schedule.Add(new ScheduleItem { Time = Minute(t), Code = ScheduleCode.Turnaround, Km = null });
        }

        if (sunset is { } ss)
        {
            schedule.Add(new ScheduleItem { Time = Minute(ss), Code = ScheduleCode.Sunset, Km = null });
        }

        if (beforeSummit)
        {
            warnings.Add(BriefingRules.TurnaroundBeforeSummit);
        }

        var fireLevel = fireResult is null ? (FireDangerLevel?)null : ReferenceDataLoader.ParseFireLevel(FireCode(fireResult.Level));
        var verdict = BriefingRules.Verdict(windowHealth, window?.Evaluation?.Verdict ?? (window is null ? null : WeatherVerdict.Unknown), fireLevel, beforeSummit);

        foreach (var (name, health) in new[] { ("window", windowHealth), ("fire", fireHealth), ("wildlife", wildHealth), ("rescue", rescueHealth) })
        {
            if (health != SectionHealth.Ok)
            {
                warnings.Add($"section.degraded.{name}");
            }
        }

        if (wild is null)
        {
            warnings.Add("section.degraded.safety");
        }

        if (elevation == ElevationSource.MetNorway)
        {
            warnings.Add(RouteAnalysisService.RoughElevationWarning);
        }

        var routeDto = routes.ToDto(r, viaOrs, elevation);
        var allSources = routeDto.Meta.Sources
            .Concat(window?.Dto.Meta.Sources ?? []).Concat(fireResult?.Meta.Sources ?? [])
            .Concat(wild?.Species.SelectMany(x => x.Meta.Sources) ?? []).Concat(rescueResult?.Meta.Sources ?? []);

        return new Briefing
        {
            Route = routeDto,
            Window = window?.Dto,
            Fire = fireResult,
            Wildlife = wild?.Species ?? [],
            Safety = wild?.Herds ?? [],
            Rescue = rescueResult,
            Schedule = schedule.OrderBy(i => i.Time).ToList(),
            Verdict = Mapping.ToDto(verdict),
            Sections = new BriefingSections
            {
                Window = Dto(windowHealth),
                Fire = Dto(fireHealth),
                Wildlife = Dto(wildHealth),
                Safety = wild is null ? SectionState.Unavailable : SectionState.Ok,
                Rescue = Dto(rescueHealth),
            },
            Meta = Sources.Meta(time.GetUtcNow(), allSources, warnings, provisional: true),
        };
    }

    private async Task<WindowOutcome?> WindowAsync(RouteResult r, Summit? summit, DateOnly date, DateTimeOffset arrival, CancellationToken ct)
    {
        var point = summit?.Point ?? r.HighestPoint;
        var alt = summit?.AltM ?? r.MaxAltM;
        var asRef = summit is null
            ? new SummitRef
            {
                Id = "route-highest-point",
                Names = new LocalizedText { El = "Υψηλότερο σημείο διαδρομής", En = "Route high point" },
                AltM = r.MaxAltM,
                Lat = Math.Round(point.Lat, 5),
                Lon = Math.Round(point.Lon, 5),
                Region = new LocalizedText { El = "", En = "" },
                Featured = false,
            }
            : null;
        var from = Hour(arrival.AddHours(-2));
        var to = Hour(arrival.AddHours(2));
        var (outcome, problem) = await summits.EvaluateAsync(summit, point, alt, date, from, to, ct, asRef).ConfigureAwait(false);
        return problem is null ? outcome : null;
    }

    private async Task<FireDanger?> FireAsync(GeoPoint p, DateOnly date, CancellationToken ct) =>
        (await fire.GetAsync(p.Lat, p.Lon, date, ct).ConfigureAwait(false)).Value;

    private async Task<WildlifeSection> WildlifeAsync(RouteResult r, int month, CancellationToken ct)
    {
        var size = domain.Value.SensitiveCellKm;
        var cells = new List<(GridCell Cell, int Order, double Alt)>();
        foreach (var km in BriefingRules.CellSampleKms(r.DistanceKm))
        {
            var i = NearestSample(r, km);
            var cell = SensitiveGrid.CellFor(r.Samples[i], size);
            if (cells.All(c => c.Cell.Id != cell.Id))
            {
                cells.Add((cell, cells.Count, r.SmoothedAltM[i]));
            }
        }

        // Presence is live GBIF data (one cached request per cell); rank every sampled cell and keep the worst three.
        var perCell = await Task.WhenAll(cells.Select(c => wildlife.SpeciesForCellAsync(c.Cell, ct))).ConfigureAwait(false);
        var candidates = new List<CellCandidate>();
        foreach (var ((cell, order, _), quick) in cells.Zip(perCell))
        {
            var herd = data.HerdZoneAt(cell.Center);
            candidates.Add(new CellCandidate(
                cell.Id,
                order,
                quick.Species.Count == 0 ? null : quick.Species.Select(s => RiskCode(s.Risk)).MinBy(RiskCodes.Rank),
                herd is not null && WildlifePresence.InSeason(month, herd.FromMonth, herd.ToMonth) ? herd.Risk : null,
                quick.Species.Count == 0 ? 0 : quick.Species.Max(s => s.PresenceScore)));
        }

        var worst = BriefingRules.WorstCells(candidates).Select(c => cells.Single(x => x.Cell.Id == c.CellId)).ToList();
        var species = worst.Select(w => perCell[cells.FindIndex(c => c.Cell.Id == w.Cell.Id)]).ToArray();
        var herds = worst.Select(w => wildlife.HerdForCell(w.Cell, month)).ToList();
        return new WildlifeSection(species, herds);
    }

    /// <summary>Runs a section with its own timeout; failures and timeouts become <c>null</c> (section unavailable).</summary>
    private static async Task<T?> Section<T>(int timeoutSeconds, Func<CancellationToken, Task<T>> run, CancellationToken ct)
    {
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        cts.CancelAfter(TimeSpan.FromSeconds(timeoutSeconds));
        try
        {
            return await run(cts.Token).ConfigureAwait(false);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested && (ex is OperationCanceledException || Upstream.IsFailure(ex, ct)))
        {
            return default;
        }
    }

    private static int NearestSample(RouteResult r, double km)
    {
        var i = 0;
        while (i < r.SampleKm.Count - 1 && r.SampleKm[i] < km)
        {
            i++;
        }

        return i;
    }

    private static DateTimeOffset Hour(DateTimeOffset t) => new(t.Year, t.Month, t.Day, t.Hour, 0, 0, t.Offset);

    private static DateTimeOffset Minute(DateTimeOffset t) => new(t.Year, t.Month, t.Day, t.Hour, t.Minute, 0, t.Offset);

    private static SectionState Dto(SectionHealth h) => h switch
    {
        SectionHealth.Ok => SectionState.Ok,
        SectionHealth.Degraded => SectionState.Degraded,
        _ => SectionState.Unavailable,
    };

    private static string RiskCode(SpeciesRisk r) => r switch
    {
        SpeciesRisk.High => RiskCodes.High,
        SpeciesRisk.HighIfClose => RiskCodes.HighIfClose,
        SpeciesRisk.Moderate => RiskCodes.Moderate,
        SpeciesRisk.Rockfall => RiskCodes.Rockfall,
        _ => RiskCodes.Low,
    };

    private static string FireCode(FireLevel l) => l switch
    {
        FireLevel.VeryLow => "very_low",
        FireLevel.Low => "low",
        FireLevel.Moderate => "moderate",
        FireLevel.High => "high",
        FireLevel.VeryHigh => "very_high",
        FireLevel.Extreme => "extreme",
        _ => "unavailable",
    };
}
