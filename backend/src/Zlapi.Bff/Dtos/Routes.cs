using System.Text.Json.Serialization;

namespace Zlapi.Bff.Dtos;

/// <summary>
/// <c>POST /api/routes/analyze</c> body: exactly one of <see cref="Polyline"/> (encoded, precision 5)
/// or the <see cref="From"/>/<see cref="To"/> waypoint pair (§11.1).
/// </summary>
public sealed record AnalyzeRouteRequest
{
    public string? Polyline { get; init; }

    public LatLon? From { get; init; }

    public LatLon? To { get; init; }
}

[JsonConverter(typeof(JsonStringEnumConverter<Band>))]
public enum Band
{
    [JsonStringEnumMemberName("lt10")] Lt10,
    [JsonStringEnumMemberName("10to25")] From10To25,
    [JsonStringEnumMemberName("25to40")] From25To40,
    [JsonStringEnumMemberName("gt40")] Gt40,
}

[JsonConverter(typeof(JsonStringEnumConverter<ExposureReason>))]
public enum ExposureReason
{
    [JsonStringEnumMemberName("steep")] Steep,
    [JsonStringEnumMemberName("sustained_steep")] SustainedSteep,
}

[JsonConverter(typeof(JsonStringEnumConverter<ExposureSeverity>))]
public enum ExposureSeverity
{
    [JsonStringEnumMemberName("caution")] Caution,
    [JsonStringEnumMemberName("high")] High,
}

[JsonConverter(typeof(JsonStringEnumConverter<GradeCode>))]
public enum GradeCode
{
    T1,
    T2,
    T3,
    T4,
    T5,
    T6,
}

public sealed record ProfilePoint
{
    public required double Km { get; init; }

    public required double AltM { get; init; }

    public required double GradePct { get; init; }
}

public sealed record RouteTime
{
    public required int NaismithMin { get; init; }

    public required int ToblerMin { get; init; }

    public required int? CalibratedMin { get; init; }

    /// <summary>[min, max] of the non-null models, rounded to 5 min.</summary>
    public required IReadOnlyList<int> RangeMin { get; init; }
}

public sealed record SteepnessShare
{
    public required Band Band { get; init; }

    public required double SharePct { get; init; }
}

public sealed record BandSegment
{
    public required double FromKm { get; init; }

    public required double ToKm { get; init; }

    public required Band Band { get; init; }
}

public sealed record ExposedSection
{
    public required double FromKm { get; init; }

    public required double ToKm { get; init; }

    public required ExposureReason Reason { get; init; }

    public required ExposureSeverity Severity { get; init; }
}

public sealed record Grade
{
    public required GradeCode Code { get; init; }

    public required IReadOnlyList<string> Reasons { get; init; }
}

public sealed record RouteAnalysis
{
    public required string RouteKey { get; init; }

    /// <summary>Simplified route, encoded polyline precision 5. Clients use it in share URLs and briefings.</summary>
    public required string Polyline { get; init; }

    public required int InputPoints { get; init; }

    public required int SimplifiedPoints { get; init; }

    public required double DistanceKm { get; init; }

    public required int AscentM { get; init; }

    public required int DescentM { get; init; }

    public required int MinAltM { get; init; }

    public required int MaxAltM { get; init; }

    public required IReadOnlyList<ProfilePoint> Profile { get; init; }

    public required RouteTime Time { get; init; }

    public required IReadOnlyList<SteepnessShare> Steepness { get; init; }

    public required IReadOnlyList<BandSegment> Segments { get; init; }

    public required IReadOnlyList<ExposedSection> Exposed { get; init; }

    public required Grade Grade { get; init; }

    public required Meta Meta { get; init; }
}
