namespace Zlapi.Bff.Dtos;

public sealed record SummitRef
{
    /// <summary>Slug, e.g. "olympus-mytikas".</summary>
    public required string Id { get; init; }

    public required LocalizedText Names { get; init; }

    public required double AltM { get; init; }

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

public enum PlaceKind
{
    Village,
    Trailhead,
    Refuge,
    Summit
}

public sealed record Place
{
    public required string Id { get; init; }

    public required PlaceKind Kind { get; init; }

    public required LocalizedText Names { get; init; }

    public required double Lat { get; init; }

    public required double Lon { get; init; }
}

public sealed record PlaceList
{
    public required IReadOnlyList<Place> Items { get; init; }

    public required Meta Meta { get; init; }
}

public enum WindowKind
{
    Forecast,
    Climatology
}

public enum FactorCode
{
    FreezingLevel,
    WindChill,
    Gusts,
    Storm,
    Fire,
    Visibility,
    Precip
}

public enum FactorStatus
{
    Ok,
    Caution,
    Bad,
    Unknown
}

public sealed record WindowFactor
{
    public required FactorCode Code { get; init; }

    public required double? Value { get; init; }

    public required string Unit { get; init; }

    public required FactorStatus Status { get; init; }

    public required double Penalty { get; init; }
}

public sealed record WindowHour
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

public sealed record Climatology
{
    /// <summary>[p10, p50, p90]</summary>
    public required IReadOnlyList<double> TempMaxC { get; init; }

    /// <summary>[p10, p50, p90]</summary>
    public required IReadOnlyList<double> WindMaxKmh { get; init; }
}

public sealed record SummitWindow
{
    public required SummitRef Summit { get; init; }

    /// <summary>YYYY-MM-DD</summary>
    public required string Date { get; init; }

    public required WindowKind Kind { get; init; }

    public required double? Score { get; init; }

    public required Verdict Verdict { get; init; }

    /// <summary>i18n code, e.g. "summit.marginal_ice_wind".</summary>
    public required string Headline { get; init; }

    public required IReadOnlyList<WindowFactor> Factors { get; init; }

    public required IReadOnlyList<WindowHour> Hourly { get; init; }

    public required TimeWindow? BestWindow { get; init; }

    public required Climatology? Climatology { get; init; }

    public required DateTimeOffset? ForecastIssuedAt { get; init; }

    public required bool Stale { get; init; }

    public required Meta Meta { get; init; }
}

public enum FireLevel
{
    VeryLow,
    Low,
    Moderate,
    High,
    VeryHigh,
    Extreme,
    Unavailable
}

public sealed record FireDanger
{
    public required FireLevel Level { get; init; }

    public required double? Fwi { get; init; }

    public required Meta Meta { get; init; }
}
