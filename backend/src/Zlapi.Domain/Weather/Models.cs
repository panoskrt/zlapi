namespace Zlapi.Domain.Weather;

/// <summary>One forecast hour at the summit (Open-Meteo, already downscaled to the summit elevation). Nulls = missing.</summary>
public sealed record HourlyWeather(
    DateTimeOffset Time,
    double? TempC,
    double? Wind10mKmh,
    double? Gust10mKmh,
    double? PrecipMm,
    double? PrecipProbabilityPct,
    int? WeatherCode,
    double? CapeJkg,
    double? FreezingLevelM,
    double? VisibilityM,
    double? Wind700Kmh,
    double? Wind750Kmh,
    double? Gph700M,
    double? Gph750M);

public enum FactorStatus
{
    Ok,
    Caution,
    Bad,
    Unknown,
}

public enum WeatherVerdict
{
    Go,
    Caution,
    NoGo,
    Unknown,
}

/// <summary>Fire danger classes (EFFIS). <see cref="Unavailable"/> means no data.</summary>
public enum FireDangerLevel
{
    VeryLow,
    Low,
    Moderate,
    High,
    VeryHigh,
    Extreme,
    Unavailable,
}

public static class FactorCodes
{
    public const string FreezingLevel = "freezing_level";
    public const string WindChill = "wind_chill";
    public const string Gusts = "gusts";
    public const string Storm = "storm";
    public const string Fire = "fire";
    public const string Visibility = "visibility";
    public const string Precip = "precip";

    /// <summary>Order used for output and tie-breaks.</summary>
    public static IReadOnlyList<string> All { get; } = [FreezingLevel, WindChill, Gusts, Storm, Fire, Visibility, Precip];
}

public sealed record FactorResult(string Code, double? Value, string Unit, FactorStatus Status, int Penalty);

public sealed record SummitHour(DateTimeOffset Time, double TempC, double WindChillC, double WindKmh, double GustKmh, double PrecipMm, double StormPct);

public sealed record SummitEvaluation(
    int Score,
    WeatherVerdict Verdict,
    string Headline,
    IReadOnlyList<FactorResult> Factors,
    IReadOnlyList<SummitHour> Hours,
    (DateTimeOffset Start, DateTimeOffset End)? BestWindow,
    IReadOnlyList<string> Warnings,
    IReadOnlyList<int> BadHourIndices)
{
    /// <summary>Start of the first hour with any factor at <c>bad</c>, if any.</summary>
    public DateTimeOffset? FirstBadHour => BadHourIndices.Count > 0 ? Hours[BadHourIndices[0]].Time : null;
}
