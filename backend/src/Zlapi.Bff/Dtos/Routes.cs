using System.Text.Json.Serialization;

namespace Zlapi.Bff.Dtos;

/// <summary>JSON body for route analysis: either an encoded polyline or two waypoints.</summary>
public sealed record RouteAnalyzeRequest
{
    /// <summary>Google encoded polyline, precision 5.</summary>
    public string? Polyline { get; init; }

    public LatLon? From { get; init; }

    public LatLon? To { get; init; }
}

public enum Band
{
    [JsonStringEnumMemberName("lt10")]
    Lt10,

    [JsonStringEnumMemberName("10to25")]
    From10To25,

    [JsonStringEnumMemberName("25to40")]
    From25To40,

    [JsonStringEnumMemberName("gt40")]
    Gt40
}

public enum ExposureReason
{
    Steep,
    SustainedSteep
}

public enum ExposureSeverity
{
    Caution,
    High
}

public enum GradeCode
{
    [JsonStringEnumMemberName("T1")]
    T1,

    [JsonStringEnumMemberName("T2")]
    T2,

    [JsonStringEnumMemberName("T3")]
    T3,

    [JsonStringEnumMemberName("T4")]
    T4,

    [JsonStringEnumMemberName("T5")]
    T5,

    [JsonStringEnumMemberName("T6")]
    T6
}

public sealed record ProfilePoint
{
    public required double Km { get; init; }

    public required double AltM { get; init; }

    public required double GradePct { get; init; }
}

public sealed record RouteTime
{
    public required double NaismithMin { get; init; }

    public required double ToblerMin { get; init; }

    public required double? CalibratedMin { get; init; }

    /// <summary>[min, max] in minutes, rounded to 5.</summary>
    public required IReadOnlyList<double> RangeMin { get; init; }
}

public sealed record SteepnessShareDto
{
    public required Band Band { get; init; }

    public required double SharePct { get; init; }
}

public sealed record RouteSegment
{
    public required double FromKm { get; init; }

    public required double ToKm { get; init; }

    public required Band Band { get; init; }
}

public sealed record ExposedSectionDto
{
    public required double FromKm { get; init; }

    public required double ToKm { get; init; }

    public required ExposureReason Reason { get; init; }

    public required ExposureSeverity Severity { get; init; }
}

public sealed record RouteGradeDto
{
    public required GradeCode Code { get; init; }

    public required IReadOnlyList<string> Reasons { get; init; }
}

public sealed record RouteAnalysis
{
    public required string RouteKey { get; init; }

    public required string Polyline { get; init; }

    public required int InputPoints { get; init; }

    public required int SimplifiedPoints { get; init; }

    public required double DistanceKm { get; init; }

    public required double AscentM { get; init; }

    public required double DescentM { get; init; }

    public required double MinAltM { get; init; }

    public required double MaxAltM { get; init; }

    public required IReadOnlyList<ProfilePoint> Profile { get; init; }

    public required RouteTime Time { get; init; }

    public required IReadOnlyList<SteepnessShareDto> Steepness { get; init; }

    public required IReadOnlyList<RouteSegment> Segments { get; init; }

    public required IReadOnlyList<ExposedSectionDto> Exposed { get; init; }

    public required RouteGradeDto Grade { get; init; }

    public required Meta Meta { get; init; }
}
