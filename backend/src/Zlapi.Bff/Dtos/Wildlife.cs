namespace Zlapi.Bff.Dtos;

public sealed record Cell
{
    public required string Id { get; init; }

    public required double SizeKm { get; init; }

    public required GeoJsonPolygon Polygon { get; init; }
}

public enum Presence
{
    Possible,
    Likely,
    VeryLikely
}

public enum SpeciesRisk
{
    Low,
    Moderate,
    High,
    HighIfClose,
    Rockfall
}

public sealed record SpeciesEntry
{
    public required string Id { get; init; }

    public required string ScientificName { get; init; }

    public required LocalizedText Names { get; init; }

    public required Presence Presence { get; init; }

    public required double PresenceScore { get; init; }

    public required SpeciesRisk Risk { get; init; }

    public required IReadOnlyList<LocalizedText> Guidance { get; init; }

    public required IReadOnlyList<string> Protection { get; init; }

    public required int? GbifRecordsInCell { get; init; }
}

public sealed record SpeciesAtCell
{
    public required Cell Cell { get; init; }

    public required IReadOnlyList<SpeciesEntry> Species { get; init; }

    public required Meta Meta { get; init; }
}

public enum Confidence
{
    Low,
    Medium,
    High
}

public sealed record MonthRange
{
    public required int FromMonth { get; init; }

    public required int ToMonth { get; init; }
}

public sealed record HerdZone
{
    public required bool Active { get; init; }

    public required RiskLevel Risk { get; init; }

    public required MonthRange Season { get; init; }

    public required Confidence Confidence { get; init; }
}

public sealed record HerdSafety
{
    public required Cell Cell { get; init; }

    public required HerdZone? HerdZone { get; init; }

    public required IReadOnlyList<LocalizedText> Guidance { get; init; }

    public required Meta Meta { get; init; }
}
