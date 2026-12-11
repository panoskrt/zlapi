using System.Text.Json.Serialization;

namespace Zlapi.Bff.Dtos;

[JsonConverter(typeof(JsonStringEnumConverter<Presence>))]
public enum Presence
{
    [JsonStringEnumMemberName("possible")] Possible,
    [JsonStringEnumMemberName("likely")] Likely,
    [JsonStringEnumMemberName("very_likely")] VeryLikely,
}

[JsonConverter(typeof(JsonStringEnumConverter<SpeciesRisk>))]
public enum SpeciesRisk
{
    [JsonStringEnumMemberName("low")] Low,
    [JsonStringEnumMemberName("moderate")] Moderate,
    [JsonStringEnumMemberName("high")] High,
    [JsonStringEnumMemberName("high_if_close")] HighIfClose,
    [JsonStringEnumMemberName("rockfall")] Rockfall,
}

[JsonConverter(typeof(JsonStringEnumConverter<RiskLevel>))]
public enum RiskLevel
{
    [JsonStringEnumMemberName("low")] Low,
    [JsonStringEnumMemberName("moderate")] Moderate,
    [JsonStringEnumMemberName("high")] High,
}

[JsonConverter(typeof(JsonStringEnumConverter<Confidence>))]
public enum Confidence
{
    [JsonStringEnumMemberName("low")] Low,
    [JsonStringEnumMemberName("medium")] Medium,
    [JsonStringEnumMemberName("high")] High,
}

public sealed record SpeciesPresence
{
    public required string Id { get; init; }

    public required string ScientificName { get; init; }

    public required LocalizedText Names { get; init; }

    public required Presence Presence { get; init; }

    public required double PresenceScore { get; init; }

    public required SpeciesRisk Risk { get; init; }

    public required IReadOnlyList<LocalizedText> Guidance { get; init; }

    public required IReadOnlyList<string> Protection { get; init; }

    /// <summary>GBIF records since 2000 in the cell and its 8 neighbours (about 15 × 15 km); presence is derived from it.</summary>
    public required int GbifRecordsNearby { get; init; }
}

/// <summary><c>GET /api/wildlife/species</c>. Keyed by cell, never by point (D-10).</summary>
public sealed record SpeciesAtCell
{
    public required Cell Cell { get; init; }

    public required IReadOnlyList<SpeciesPresence> Species { get; init; }

    public required Meta Meta { get; init; }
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

/// <summary><c>GET /api/safety/animals</c>.</summary>
public sealed record HerdSafety
{
    public required Cell Cell { get; init; }

    public required HerdZone? HerdZone { get; init; }

    public required IReadOnlyList<LocalizedText> Guidance { get; init; }

    public required Meta Meta { get; init; }
}
