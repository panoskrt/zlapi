using NetTopologySuite.Geometries;
using Zlapi.Domain.Geo;
using Zlapi.Domain.Wildlife;

namespace Zlapi.ReferenceData;

/// <summary>Localized data text from a reference file (D-11).</summary>
public sealed record Text(string El, string En);

public sealed record DataSource(string Name, string Url, string Licence);

public sealed record Manifest(DateTimeOffset DataUpdatedAt, IReadOnlyList<DataSource> Sources);

public sealed record Summit(string Id, Text Names, int AltM, int? DemAltM, double Lat, double Lon, Text Region, bool Featured)
{
    public GeoPoint Point => new(Lat, Lon);
}

public enum PointKind
{
    Refuge,
    Water,
    Helipad,
    Roadhead,
}

/// <summary>A refuge, spring, helipad or road access point. <see cref="Grid"/> is EPSG:2100.</summary>
/// <remarks><see cref="AltM"/> is null while DataGen has not yet sampled the DEM for the point.</remarks>
public sealed record RefPoint(string Id, PointKind Kind, Text Names, double Lat, double Lon, int? AltM, bool? Staffed, string? Source)
{
    public GeoPoint Point => new(Lat, Lon);

    public GridPoint Grid { get; } = Projections.ToGrid(new GeoPoint(Lat, Lon));
}

public sealed record Species(
    string Id,
    string ScientificName,
    Text Names,
    long? GbifTaxonKey,
    Geometry Regions,
    int MinAltM,
    int MaxAltM,
    IReadOnlySet<int> Months,
    double BaseLikelihood,
    string Risk,
    IReadOnlyList<Text> Guidance,
    IReadOnlyList<string> Protection)
{
    public SpeciesModel Model => new(Id, MinAltM, MaxAltM, Months, BaseLikelihood, Risk);
}

public sealed record HerdZoneData(
    string Id,
    Text Names,
    Geometry Area,
    string Risk,
    int FromMonth,
    int ToMonth,
    string Confidence,
    IReadOnlyList<Text> Guidance);

/// <summary>p10/p50/p90 per day of year for one summit.</summary>
public sealed record Climatology(string SummitId, IReadOnlyDictionary<int, (double[] TempMaxC, double[] WindMaxKmh)> Days)
{
    public (double[] TempMaxC, double[] WindMaxKmh)? For(DateOnly date)
    {
        var doy = date.DayOfYear;
        return Days.TryGetValue(doy, out var v) ? v : Days.TryGetValue(Math.Min(doy, 365), out var w) ? w : null;
    }
}
