namespace Zlapi.Domain.Geo;

/// <summary>WGS84 point in decimal degrees.</summary>
public readonly record struct GeoPoint(double Lat, double Lon);

/// <summary>Projected EPSG:2100 (GGRS87 / Greek Grid) point in metres.</summary>
public readonly record struct GridPoint(double X, double Y)
{
    public double DistanceTo(GridPoint other) => Math.Sqrt(((X - other.X) * (X - other.X)) + ((Y - other.Y) * (Y - other.Y)));
}

/// <summary>Supported area (§5.4): Greece bbox [19.3, 34.7, 29.7, 41.8].</summary>
public static class GreeceBounds
{
    public const double MinLon = 19.3;
    public const double MinLat = 34.7;
    public const double MaxLon = 29.7;
    public const double MaxLat = 41.8;

    public static bool Contains(GeoPoint p) =>
        double.IsFinite(p.Lat) && double.IsFinite(p.Lon)
        && p.Lon >= MinLon && p.Lon <= MaxLon && p.Lat >= MinLat && p.Lat <= MaxLat;
}

/// <summary>Spherical helpers (mean Earth radius 6,371.0088 km).</summary>
public static class Spherical
{
    public const double EarthRadiusKm = 6371.0088;

    public static double HaversineKm(GeoPoint a, GeoPoint b)
    {
        var dLat = ToRad(b.Lat - a.Lat);
        var dLon = ToRad(b.Lon - a.Lon);
        var h = (Math.Sin(dLat / 2) * Math.Sin(dLat / 2))
                + (Math.Cos(ToRad(a.Lat)) * Math.Cos(ToRad(b.Lat)) * Math.Sin(dLon / 2) * Math.Sin(dLon / 2));
        return 2 * EarthRadiusKm * Math.Asin(Math.Min(1, Math.Sqrt(h)));
    }

    /// <summary>Initial great-circle bearing from <paramref name="a"/> to <paramref name="b"/>, 0–359 degrees.</summary>
    public static double InitialBearingDeg(GeoPoint a, GeoPoint b)
    {
        var φ1 = ToRad(a.Lat);
        var φ2 = ToRad(b.Lat);
        var Δλ = ToRad(b.Lon - a.Lon);
        var y = Math.Sin(Δλ) * Math.Cos(φ2);
        var x = (Math.Cos(φ1) * Math.Sin(φ2)) - (Math.Sin(φ1) * Math.Cos(φ2) * Math.Cos(Δλ));
        var θ = Math.Atan2(y, x) * 180 / Math.PI;
        return (θ + 360) % 360;
    }

    private static double ToRad(double deg) => deg * Math.PI / 180;
}
