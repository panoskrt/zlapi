using System.Text.Json.Serialization;

namespace Zlapi.Bff.Dtos;

[JsonConverter(typeof(JsonStringEnumConverter<PlaceKind>))]
public enum PlaceKind
{
    [JsonStringEnumMemberName("refuge")] Refuge,
    [JsonStringEnumMemberName("water")] Water,
    [JsonStringEnumMemberName("helipad")] Helipad,
    [JsonStringEnumMemberName("roadhead")] Roadhead,
}

[JsonConverter(typeof(JsonStringEnumConverter<HelicopterOutlook>))]
public enum HelicopterOutlook
{
    [JsonStringEnumMemberName("weather_dependent")] WeatherDependent,
    [JsonStringEnumMemberName("unlikely_at_night")] UnlikelyAtNight,
}

public sealed record GridCoordinate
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
    public required string Decimal { get; init; }

    public required string Dms { get; init; }

    public required GridCoordinate Egsa87 { get; init; }

    public required UtmCoordinate Utm { get; init; }
}

public sealed record Position
{
    public required double Lat { get; init; }

    public required double Lon { get; init; }

    public required int? AltM { get; init; }

    public required CoordinateFormats Formats { get; init; }
}

public sealed record NearestPlace
{
    public required PlaceKind Kind { get; init; }

    public required string Id { get; init; }

    public required LocalizedText Names { get; init; }

    public required double DistanceKm { get; init; }

    public required int BearingDeg { get; init; }

    public required int EstMinutes { get; init; }

    public required bool? Staffed { get; init; }
}

public sealed record Coverage
{
    /// <summary>Always <c>unknown</c> in v1.</summary>
    public required string Status { get; init; }
}

public sealed record RescueEstimate
{
    /// <summary>[min, max] hours, rounded to 0.5 (provisional, H5).</summary>
    public required IReadOnlyList<double> GroundHours { get; init; }

    public required HelicopterOutlook Helicopter { get; init; }

    public required bool Provisional { get; init; }
}

/// <summary><c>GET /api/rescue/context</c>.</summary>
public sealed record RescueContext
{
    public required Position Position { get; init; }

    public required IReadOnlyList<NearestPlace> Nearest { get; init; }

    public required Coverage Coverage { get; init; }

    public required RescueEstimate RescueEstimate { get; init; }

    public required string EmergencyNumber { get; init; }

    public required Meta Meta { get; init; }
}
