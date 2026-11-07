using ProjNet.CoordinateSystems;
using ProjNet.CoordinateSystems.Transformations;

namespace Zlapi.Domain.Geo;

public sealed record SensitiveCell(
    string Id,
    double SizeKm,
    IReadOnlyList<GeoPoint> Polygon);

public static class SensitiveGrid
{
    private const string Ggrs87Wkt =
        "PROJCS[\"GGRS87 / Greek Grid\",GEOGCS[\"GGRS87\",DATUM[\"Greek Geodetic Reference System 1987\",SPHEROID[\"GRS 1980\",6378137,298.257222101],TOWGS84[-199.87,74.79,246.62,0,0,0,0]],PRIMEM[\"Greenwich\",0],UNIT[\"degree\",0.0174532925199433]],PROJECTION[\"Transverse_Mercator\"],PARAMETER[\"latitude_of_origin\",0],PARAMETER[\"central_meridian\",24],PARAMETER[\"scale_factor\",0.9996],PARAMETER[\"false_easting\",500000],PARAMETER[\"false_northing\",0],UNIT[\"metre\",1]]";
    private static readonly Lazy<(MathTransform Forward, MathTransform Reverse)> Transforms = new(CreateTransforms);

    public static SensitiveCell Generalize(GeoPoint point, double cellSizeKm = 5)
    {
        ArgumentNullException.ThrowIfNull(point);
        point.Validate();
        if (!double.IsFinite(cellSizeKm) || cellSizeKm < 5)
        {
            throw new ArgumentOutOfRangeException(nameof(cellSizeKm), "Sensitive cells must be at least 5 km wide.");
        }

        var cellSizeM = cellSizeKm * 1000;
        if (!double.IsFinite(cellSizeM))
        {
            throw new ArgumentOutOfRangeException(nameof(cellSizeKm), "Cell size is too large.");
        }

        var projected = Transforms.Value.Forward.Transform([point.Longitude, point.Latitude]);
        var cellX = checked((long)Math.Floor(projected[0] / cellSizeM));
        var cellY = checked((long)Math.Floor(projected[1] / cellSizeM));
        var minimumX = cellX * cellSizeM;
        var minimumY = cellY * cellSizeM;
        var maximumX = minimumX + cellSizeM;
        var maximumY = minimumY + cellSizeM;
        var corners = new[]
        {
            ToWgs84(minimumX, minimumY),
            ToWgs84(maximumX, minimumY),
            ToWgs84(maximumX, maximumY),
            ToWgs84(minimumX, maximumY),
            ToWgs84(minimumX, minimumY)
        };

        return new SensitiveCell($"E{cellX}N{cellY}", cellSizeKm, corners);
    }

    private static GeoPoint ToWgs84(double x, double y)
    {
        var coordinate = Transforms.Value.Reverse.Transform([x, y]);
        return new GeoPoint(coordinate[1], coordinate[0]);
    }

    private static (MathTransform Forward, MathTransform Reverse) CreateTransforms()
    {
        var ggrs87 = new CoordinateSystemFactory().CreateFromWkt(Ggrs87Wkt);
        var transformationFactory = new CoordinateTransformationFactory();
        return (
            transformationFactory.CreateFromCoordinateSystems(GeographicCoordinateSystem.WGS84, ggrs87).MathTransform,
            transformationFactory.CreateFromCoordinateSystems(ggrs87, GeographicCoordinateSystem.WGS84).MathTransform);
    }
}
