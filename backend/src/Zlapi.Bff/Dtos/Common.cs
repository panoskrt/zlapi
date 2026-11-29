using System.Text.Json.Serialization;

namespace Zlapi.Bff.Dtos;

/// <summary>Localized data text from reference files (D-11). Never UI prose.</summary>
public sealed record LocalizedText
{
    public required string El { get; init; }

    public required string En { get; init; }
}

public sealed record LatLon
{
    public required double Lat { get; init; }

    public required double Lon { get; init; }
}

public sealed record Source
{
    public required string Name { get; init; }

    public required string Url { get; init; }

    public required string Licence { get; init; }
}

/// <summary>Carried by every data response (PLAN.md §12).</summary>
public sealed record Meta
{
    public required DateTimeOffset DataUpdatedAt { get; init; }

    public required IReadOnlyList<Source> Sources { get; init; }

    public required string Attribution { get; init; }

    public required IReadOnlyList<string> Warnings { get; init; }

    public required bool Provisional { get; init; }
}

/// <summary>GeoJSON Polygon, coordinates as [lon, lat].</summary>
public sealed record GeoJsonPolygon
{
    /// <summary>Always <c>Polygon</c>.</summary>
    public required string Type { get; init; }

    public required IReadOnlyList<IReadOnlyList<IReadOnlyList<double>>> Coordinates { get; init; }
}

/// <summary>A generalized grid cell (D-10, §11.6).</summary>
public sealed record Cell
{
    public required string Id { get; init; }

    public required int SizeKm { get; init; }

    public required GeoJsonPolygon Polygon { get; init; }
}

[JsonConverter(typeof(JsonStringEnumConverter<Status>))]
public enum Status
{
    [JsonStringEnumMemberName("ok")] Ok,
    [JsonStringEnumMemberName("caution")] Caution,
    [JsonStringEnumMemberName("bad")] Bad,
    [JsonStringEnumMemberName("unknown")] Unknown,
}

[JsonConverter(typeof(JsonStringEnumConverter<Verdict>))]
public enum Verdict
{
    [JsonStringEnumMemberName("go")] Go,
    [JsonStringEnumMemberName("caution")] Caution,
    [JsonStringEnumMemberName("no_go")] NoGo,
    [JsonStringEnumMemberName("unknown")] Unknown,
}
