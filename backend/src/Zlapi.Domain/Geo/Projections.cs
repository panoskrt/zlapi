using ProjNet.CoordinateSystems;
using ProjNet.CoordinateSystems.Transformations;

namespace Zlapi.Domain.Geo;

/// <summary>
/// WGS84 ↔ EPSG:2100 (GGRS87 / Greek Grid) with the official TOWGS84 -199.87,74.79,246.62 shift (§11.8),
/// and WGS84 → UTM 34N/35N. Thread-safe: the underlying ProjNet transforms are stateless.
/// </summary>
public static class Projections
{
    private const string Egsa87Wkt =
        "PROJCS[\"GGRS87 / Greek Grid\",GEOGCS[\"GGRS87\",DATUM[\"Greek_Geodetic_Reference_System_1987\"," +
        "SPHEROID[\"GRS 1980\",6378137,298.257222101,AUTHORITY[\"EPSG\",\"7019\"]],TOWGS84[-199.87,74.79,246.62,0,0,0,0]," +
        "AUTHORITY[\"EPSG\",\"6121\"]],PRIMEM[\"Greenwich\",0,AUTHORITY[\"EPSG\",\"8901\"]],UNIT[\"degree\",0.0174532925199433," +
        "AUTHORITY[\"EPSG\",\"9122\"]],AUTHORITY[\"EPSG\",\"4121\"]],PROJECTION[\"Transverse_Mercator\"]," +
        "PARAMETER[\"latitude_of_origin\",0],PARAMETER[\"central_meridian\",24],PARAMETER[\"scale_factor\",0.9996]," +
        "PARAMETER[\"false_easting\",500000],PARAMETER[\"false_northing\",0],UNIT[\"metre\",1,AUTHORITY[\"EPSG\",\"9001\"]]," +
        "AXIS[\"Easting\",EAST],AXIS[\"Northing\",NORTH],AUTHORITY[\"EPSG\",\"2100\"]]";

    private static readonly MathTransform ToEgsa;
    private static readonly MathTransform FromEgsa;
    private static readonly MathTransform ToUtm34;
    private static readonly MathTransform ToUtm35;

#pragma warning disable CA1810 // explicit static ctor keeps the transform set-up in one place
    static Projections()
#pragma warning restore CA1810
    {
        var csFactory = new CoordinateSystemFactory();
        var ctFactory = new CoordinateTransformationFactory();
        var wgs84 = GeographicCoordinateSystem.WGS84;
        var egsa = (ProjectedCoordinateSystem)csFactory.CreateFromWkt(Egsa87Wkt);

        ToEgsa = ctFactory.CreateFromCoordinateSystems(wgs84, egsa).MathTransform;
        FromEgsa = ctFactory.CreateFromCoordinateSystems(egsa, wgs84).MathTransform;
        ToUtm34 = ctFactory.CreateFromCoordinateSystems(wgs84, ProjectedCoordinateSystem.WGS84_UTM(34, true)).MathTransform;
        ToUtm35 = ctFactory.CreateFromCoordinateSystems(wgs84, ProjectedCoordinateSystem.WGS84_UTM(35, true)).MathTransform;
    }

    public static GridPoint ToGrid(GeoPoint p)
    {
        var (x, y) = ToEgsa.Transform(p.Lon, p.Lat);
        return new GridPoint(x, y);
    }

    public static GeoPoint ToGeo(GridPoint g)
    {
        var (lon, lat) = FromEgsa.Transform(g.X, g.Y);
        return new GeoPoint(lat, lon);
    }

    /// <summary>UTM zone for Greece: 34 west of 24°E, 35 from 24°E.</summary>
    public static int UtmZone(double lon) => lon < 24 ? 34 : 35;

    public static (int Zone, double Easting, double Northing) ToUtm(GeoPoint p)
    {
        var zone = UtmZone(p.Lon);
        var (e, n) = (zone == 34 ? ToUtm34 : ToUtm35).Transform(p.Lon, p.Lat);
        return (zone, e, n);
    }
}
