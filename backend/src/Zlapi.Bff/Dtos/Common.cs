namespace Zlapi.Bff.Dtos;

public sealed record LocalizedText
{
    public required string El { get; init; }

    public required string En { get; init; }
}

public sealed record SourceRef
{
    public required string Name { get; init; }

    public required string Url { get; init; }

    public required string Licence { get; init; }
}

public sealed record Meta
{
    public required DateTimeOffset DataUpdatedAt { get; init; }

    public required IReadOnlyList<SourceRef> Sources { get; init; }

    public required string Attribution { get; init; }

    public required IReadOnlyList<string> Warnings { get; init; }

    public required bool Provisional { get; init; }
}

public sealed record LatLon
{
    public required double Lat { get; init; }

    public required double Lon { get; init; }
}

public sealed record GeoJsonPolygon
{
    public required string Type { get; init; }

    /// <summary>Rings of [lon, lat] positions.</summary>
    public required IReadOnlyList<IReadOnlyList<IReadOnlyList<double>>> Coordinates { get; init; }
}

public enum RiskLevel
{
    Low,
    Moderate,
    High
}

public enum Verdict
{
    Go,
    Caution,
    NoGo,
    Unknown
}

public enum SectionStatus
{
    Ok,
    Degraded,
    Unavailable
}
