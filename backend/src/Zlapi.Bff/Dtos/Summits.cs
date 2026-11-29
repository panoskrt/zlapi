using System.Text.Json.Serialization;

namespace Zlapi.Bff.Dtos;

public sealed record SummitRef
{
    /// <summary>Slug, e.g. <c>olympus-mytikas</c>.</summary>
    public required string Id { get; init; }

    public required LocalizedText Names { get; init; }

    public required int AltM { get; init; }

    public required double Lat { get; init; }

    public required double Lon { get; init; }

    public required LocalizedText Region { get; init; }

    public required bool Featured { get; init; }
}

public sealed record SummitList
{
    public required IReadOnlyList<SummitRef> Items { get; init; }

    public required Meta Meta { get; init; }
}

/// <summary><c>GET /api/summits/{id}</c>.</summary>
public sealed record SummitDetail
{
    public required SummitRef Summit { get; init; }

    public required Meta Meta { get; init; }
}

[JsonConverter(typeof(JsonStringEnumConverter<WindowKind>))]
public enum WindowKind
{
    [JsonStringEnumMemberName("forecast")] Forecast,
    [JsonStringEnumMemberName("climatology")] Climatology,
}

[JsonConverter(typeof(JsonStringEnumConverter<FactorCode>))]
public enum FactorCode
{
    [JsonStringEnumMemberName("freezing_level")] FreezingLevel,
    [JsonStringEnumMemberName("wind_chill")] WindChill,
    [JsonStringEnumMemberName("gusts")] Gusts,
    [JsonStringEnumMemberName("storm")] Storm,
    [JsonStringEnumMemberName("fire")] Fire,
    [JsonStringEnumMemberName("visibility")] Visibility,
    [JsonStringEnumMemberName("precip")] Precip,
}

public sealed record Factor
{
    public required FactorCode Code { get; init; }

    public required double? Value { get; init; }

    public required string Unit { get; init; }

    public required Status Status { get; init; }

    public required int Penalty { get; init; }
}

public sealed record HourlyPoint
{
    public required DateTimeOffset Time { get; init; }

    public required double TempC { get; init; }

    public required double WindChillC { get; init; }

    public required double WindKmh { get; init; }

    public required double GustKmh { get; init; }

    public required double PrecipMm { get; init; }

    public required double StormPct { get; init; }
}

public sealed record TimeWindow
{
    public required DateTimeOffset Start { get; init; }

    public required DateTimeOffset End { get; init; }
}

/// <summary>p10, p50, p90 for the day of year ±7 days (2005–2024).</summary>
public sealed record ClimatologySummary
{
    public required IReadOnlyList<double> TempMaxC { get; init; }

    public required IReadOnlyList<double> WindMaxKmh { get; init; }
}

public sealed record SummitWindow
{
    public required SummitRef Summit { get; init; }

    public required DateOnly Date { get; init; }

    public required WindowKind Kind { get; init; }

    public required int? Score { get; init; }

    public required Verdict Verdict { get; init; }

    /// <summary>Headline code, e.g. <c>summit.marginal_ice_wind</c>. Text comes from frontend i18n.</summary>
    public required string Headline { get; init; }

    public required IReadOnlyList<Factor> Factors { get; init; }

    public required IReadOnlyList<HourlyPoint> Hourly { get; init; }

    public required TimeWindow? BestWindow { get; init; }

    public required ClimatologySummary? Climatology { get; init; }

    public required DateTimeOffset? ForecastIssuedAt { get; init; }

    public required bool Stale { get; init; }

    public required Meta Meta { get; init; }
}

[JsonConverter(typeof(JsonStringEnumConverter<FireLevel>))]
public enum FireLevel
{
    [JsonStringEnumMemberName("very_low")] VeryLow,
    [JsonStringEnumMemberName("low")] Low,
    [JsonStringEnumMemberName("moderate")] Moderate,
    [JsonStringEnumMemberName("high")] High,
    [JsonStringEnumMemberName("very_high")] VeryHigh,
    [JsonStringEnumMemberName("extreme")] Extreme,
    [JsonStringEnumMemberName("unavailable")] Unavailable,
}

public sealed record FireDanger
{
    public required FireLevel Level { get; init; }

    public required double? Fwi { get; init; }

    public required Meta Meta { get; init; }
}
