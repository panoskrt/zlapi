using ProjNet.CoordinateSystems;
using ProjNet.CoordinateSystems.Transformations;

namespace Zlapi.DataGen.Infra;

internal static class Geo
{
    /// <summary>Greece bbox [minLon, minLat, maxLon, maxLat] (PLAN.md §5.4).</summary>
    public static readonly double[] GreeceBbox = [19.3, 34.7, 29.7, 41.8];

    /// <summary>EPSG:2100 (GGRS87 / Greek Grid) with the TOWGS84 parameters from PLAN.md §11.8.</summary>
    public const string GreekGridWkt =
        "PROJCS[\"GGRS87 / Greek Grid\",GEOGCS[\"GGRS87\",DATUM[\"Greek_Geodetic_Reference_System_1987\"," +
        "SPHEROID[\"GRS 1980\",6378137,298.257222101,AUTHORITY[\"EPSG\",\"7019\"]],TOWGS84[-199.87,74.79,246.62,0,0,0,0]," +
        "AUTHORITY[\"EPSG\",\"6121\"]],PRIMEM[\"Greenwich\",0,AUTHORITY[\"EPSG\",\"8901\"]],UNIT[\"degree\",0.0174532925199433," +
        "AUTHORITY[\"EPSG\",\"9122\"]],AUTHORITY[\"EPSG\",\"4121\"]],PROJECTION[\"Transverse_Mercator\"]," +
        "PARAMETER[\"latitude_of_origin\",0],PARAMETER[\"central_meridian\",24],PARAMETER[\"scale_factor\",0.9996]," +
        "PARAMETER[\"false_easting\",500000],PARAMETER[\"false_northing\",0],UNIT[\"metre\",1,AUTHORITY[\"EPSG\",\"9001\"]]," +
        "AUTHORITY[\"EPSG\",\"2100\"]]";

    private static readonly Lazy<(MathTransform Forward, MathTransform Inverse)> Transforms = new(() =>
    {
        var grid = (ProjectedCoordinateSystem)new CoordinateSystemFactory().CreateFromWkt(GreekGridWkt);
        var t = new CoordinateTransformationFactory().CreateFromCoordinateSystems(GeographicCoordinateSystem.WGS84, grid);
        var inverse = t.MathTransform.Inverse();
        return (t.MathTransform, inverse);
    });

    public static double Round6(double v) => Math.Round(v, 6, MidpointRounding.AwayFromZero);

    public static bool InGreece(double lon, double lat) =>
        lon >= GreeceBbox[0] && lat >= GreeceBbox[1] && lon <= GreeceBbox[2] && lat <= GreeceBbox[3];

    /// <summary>WGS84 lon/lat → EPSG:2100 x/y metres.</summary>
    public static (double X, double Y) ToGrid(double lon, double lat)
    {
        var (x, y) = Transforms.Value.Forward.Transform(lon, lat);
        return (x, y);
    }

    /// <summary>EPSG:2100 x/y metres → WGS84 lon/lat.</summary>
    public static (double Lon, double Lat) FromGrid(double x, double y)
    {
        var (lon, lat) = Transforms.Value.Inverse.Transform(x, y);
        return (lon, lat);
    }

    public static double HaversineKm(double lat1, double lon1, double lat2, double lon2)
    {
        const double R = 6371.0088;
        var dLat = DegToRad(lat2 - lat1);
        var dLon = DegToRad(lon2 - lon1);
        var h = (Math.Sin(dLat / 2) * Math.Sin(dLat / 2)) +
                (Math.Cos(DegToRad(lat1)) * Math.Cos(DegToRad(lat2)) * Math.Sin(dLon / 2) * Math.Sin(dLon / 2));
        return 2 * R * Math.Asin(Math.Min(1, Math.Sqrt(h)));
    }

    private static double DegToRad(double d) => d * Math.PI / 180;
}
