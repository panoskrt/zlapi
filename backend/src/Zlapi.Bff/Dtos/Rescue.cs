using System.Text.Json.Serialization;

namespace Zlapi.Bff.Dtos;

public sealed record Egsa87Coordinate
{
    public required double X { get; init; }

    public required double Y { get; init; }

    public required string Text { get; init; }
}

public sealed record UtmCoordinate
{
    public required string Zone { get; init; }

    public required double E { get; init; }

    public required double N { get; init; }

    public required string Text { get; init; }
}

public sealed record CoordinateFormats
{
    [JsonPropertyName("decimal")]
    public required string DecimalDegrees { get; init; }

    public required string Dms { get; init; }

    public required Egsa87Coordinate Egsa87 { get; init; }

    public required UtmCoordinate Utm { get; init; }
}

public sealed record RescuePosition
{
    public required double Lat { get; init; }

    public required double Lon { get; init; }

    public required double? AltM { get; init; }

    public required CoordinateFormats Formats { get; init; }
}

public enum NearestKind
{
    Refuge,
    Water,
    Helipad,
    Roadhead
}

public sealed record NearestPoint
{
    public required NearestKind Kind { get; init; }

    public required string Id { get; init; }

    public required LocalizedText Names { get; init; }

    public required double DistanceKm { get; init; }

    public required double BearingDeg { get; init; }

    public required double EstMinutes { get; init; }

    public required bool? Staffed { get; init; }
}

public enum CoverageStatus
{
    Unknown
}

public sealed record Coverage
{
    public required CoverageStatus Status { get; init; }
}

public enum HelicopterAvailability
{
    WeatherDependent,
    UnlikelyAtNight
}

public sealed record RescueEstimate
{
    /// <summary>[min, max] hours.</summary>
    public required IReadOnlyList<double> GroundHours { get; init; }

    public required HelicopterAvailability Helicopter { get; init; }

    public required bool Provisional { get; init; }
}

public sealed record RescueContext
{
    public required RescuePosition Position { get; init; }

    public required IReadOnlyList<NearestPoint> Nearest { get; init; }

    public required Coverage Coverage { get; init; }

    public required RescueEstimate RescueEstimate { get; init; }

    public required string EmergencyNumber { get; init; }

    public required Meta Meta { get; init; }
}
