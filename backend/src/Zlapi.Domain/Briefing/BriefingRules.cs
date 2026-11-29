using Zlapi.Domain.Weather;
using Zlapi.Domain.Wildlife;

namespace Zlapi.Domain.Briefing;

public enum SectionHealth
{
    Ok,
    Degraded,
    Unavailable,
}

/// <summary>Cell candidate along a route with what is known about it, for "worst first" ranking.</summary>
public sealed record CellCandidate(string CellId, int RouteOrder, string? WorstSpeciesRisk, string? HerdRisk, double MaxPresenceScore);

/// <summary>Briefing composition rules (§11.9; provisional, H2).</summary>
public static class BriefingRules
{
    public const int MaxCells = 3;
    public const string TurnaroundBeforeSummit = "briefing.turnaround_before_summit";

    /// <summary>
    /// Turnaround = earlier of (first bad hour − 30 min) and (sunset − descentMin − 60 min). Null when neither applies.
    /// </summary>
    public static DateTimeOffset? Turnaround(DateTimeOffset? firstBadHour, DateTimeOffset? sunset, double descentMin)
    {
        DateTimeOffset? byWeather = firstBadHour?.AddMinutes(-30);
        DateTimeOffset? byLight = sunset?.AddMinutes(-descentMin - 60);
        return (byWeather, byLight) switch
        {
            ({ } w, { } l) => w < l ? w : l,
            ({ } w, null) => w,
            (null, { } l) => l,
            _ => null,
        };
    }

    public static bool TurnaroundBeforeSummitArrival(DateTimeOffset? turnaround, DateTimeOffset summitArrival) =>
        turnaround is { } t && t < summitArrival;

    /// <summary>The verdict rule of §11.9, evaluated in order.</summary>
    public static WeatherVerdict Verdict(SectionHealth windowSection, WeatherVerdict? window, FireDangerLevel? fire, bool turnaroundBeforeSummit)
    {
        if (window == WeatherVerdict.NoGo || fire == FireDangerLevel.Extreme)
        {
            return WeatherVerdict.NoGo;
        }

        if (windowSection != SectionHealth.Ok || window is null or WeatherVerdict.Unknown)
        {
            return WeatherVerdict.Unknown;
        }

        if (window == WeatherVerdict.Caution || turnaroundBeforeSummit || fire == FireDangerLevel.VeryHigh)
        {
            return WeatherVerdict.Caution;
        }

        return WeatherVerdict.Go;
    }

    /// <summary>Ranks cells worst first (species risk, herd risk, presence score, route order) and keeps the top 3.</summary>
    public static IReadOnlyList<CellCandidate> WorstCells(IEnumerable<CellCandidate> cells) =>
        cells.OrderBy(c => c.WorstSpeciesRisk is null ? int.MaxValue : RiskCodes.Rank(c.WorstSpeciesRisk))
            .ThenBy(c => RiskCodes.HerdRank(c.HerdRisk))
            .ThenByDescending(c => c.MaxPresenceScore)
            .ThenBy(c => c.RouteOrder)
            .Take(MaxCells)
            .ToList();

    /// <summary>Distances (km) at which to sample cells: every 1 km plus both ends.</summary>
    public static IReadOnlyList<double> CellSampleKms(double lengthKm)
    {
        var result = new List<double>();
        for (var km = 0.0; km < lengthKm; km += 1)
        {
            result.Add(km);
        }

        result.Add(lengthKm);
        return result;
    }
}
