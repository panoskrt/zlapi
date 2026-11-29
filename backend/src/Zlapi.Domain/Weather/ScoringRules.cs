namespace Zlapi.Domain.Weather;

public sealed record PenaltyPair(double CautionThreshold, int Caution, double BadThreshold, int Bad);

public sealed record FirePenalties(int High, int VeryHigh, int Extreme);

public sealed record StormRules(IReadOnlyList<int> ThunderCodes, double CapeHigh, double CapeHighPct, double CapeMid, double CapeMidPct);

public sealed record HardStops(double StormAbovePct, double GustsAboveKmh, FireDangerLevel FireLevel);

/// <summary>
/// Headline rule from <c>scoring.json</c>. <see cref="When"/> is one of
/// <c>hardStop:&lt;storm|gusts|fire&gt;</c>, <c>top2:a+b|c+d</c>, <c>top1:a|b</c>, <c>noPenalty</c>, <c>climatology</c>, <c>default</c>.
/// </summary>
public sealed record HeadlineRule(string Code, string When);

/// <summary>Provisional scoring configuration (§11.5, H2), loaded from <c>data/scoring.json</c>.</summary>
public sealed record ScoringRules(
    int GoThreshold,
    int CautionThreshold,
    double FreezingCautionWithinM,
    int FreezingCaution,
    int FreezingBad,
    PenaltyPair WindChill,
    PenaltyPair Gusts,
    PenaltyPair Storm,
    FirePenalties Fire,
    PenaltyPair Visibility,
    PenaltyPair Precip,
    HardStops HardStops,
    StormRules StormRules,
    double PressureLevelsFromAltM,
    double GustFactor,
    IReadOnlyList<HeadlineRule> Headlines,
    double TimeModelA,
    double TimeModelB)
{
    /// <summary>The provisional values from PLAN.md §11.4–§11.5 (mirrors data/scoring.json).</summary>
    public static ScoringRules Default { get; } = new(
        70,
        45,
        300,
        10,
        25,
        new PenaltyPair(-10, 15, -20, 30),
        new PenaltyPair(50, 15, 70, 35),
        new PenaltyPair(20, 20, 40, 40),
        new FirePenalties(10, 20, 40),
        new PenaltyPair(1000, 5, 200, 15),
        new PenaltyPair(1, 5, 5, 15),
        new HardStops(50, 90, FireDangerLevel.Extreme),
        new StormRules([95, 96, 99], 1000, 40, 500, 20),
        2000,
        1.4,
        [
            new("summit.thunderstorms", "hardStop:storm"),
            new("summit.dangerous_wind", "hardStop:gusts"),
            new("summit.extreme_fire", "hardStop:fire"),
            new("summit.marginal_ice_wind", "top2:freezing_level+wind_chill|freezing_level+gusts"),
            new("summit.marginal_storm_wind", "top2:storm+gusts"),
            new("summit.storm_risk", "top1:storm"),
            new("summit.windy_cold", "top1:gusts|wind_chill"),
            new("summit.icy", "top1:freezing_level"),
            new("summit.poor_visibility_wet", "top1:visibility|precip"),
            new("summit.fire_danger", "top1:fire"),
            new("summit.good_conditions", "noPenalty"),
            new("summit.seasonal_outlook", "climatology"),
            new("summit.mixed_conditions", "default"),
        ],
        0.5,
        0.5);
}
