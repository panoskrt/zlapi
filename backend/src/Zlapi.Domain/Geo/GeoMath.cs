using System.Globalization;

namespace Zlapi.Domain.Geo;

public sealed record GeoPoint(double Latitude, double Longitude)
{
    public void Validate()
    {
        if (!double.IsFinite(Latitude) || Latitude is < -90 or > 90)
        {
            throw new ArgumentOutOfRangeException(nameof(Latitude), "Latitude must be within [-90, 90].");
        }

        if (!double.IsFinite(Longitude) || Longitude is < -180 or > 180)
        {
            throw new ArgumentOutOfRangeException(nameof(Longitude), "Longitude must be within [-180, 180].");
        }
    }
}

public static class GeoMath
{
    private const double EarthRadiusKm = 6371.0088;

    public static double HaversineDistanceKm(GeoPoint from, GeoPoint to)
    {
        ArgumentNullException.ThrowIfNull(from);
        ArgumentNullException.ThrowIfNull(to);
        from.Validate();
        to.Validate();

        var latitudeDelta = DegreesToRadians(to.Latitude - from.Latitude);
        var longitudeDelta = DegreesToRadians(to.Longitude - from.Longitude);
        var fromLatitude = DegreesToRadians(from.Latitude);
        var toLatitude = DegreesToRadians(to.Latitude);
        var haversine = Math.Pow(Math.Sin(latitudeDelta / 2), 2) +
            Math.Cos(fromLatitude) * Math.Cos(toLatitude) * Math.Pow(Math.Sin(longitudeDelta / 2), 2);

        return 2 * EarthRadiusKm * Math.Asin(Math.Sqrt(Math.Clamp(haversine, 0, 1)));
    }

    public static double InitialBearingDegrees(GeoPoint from, GeoPoint to)
    {
        ArgumentNullException.ThrowIfNull(from);
        ArgumentNullException.ThrowIfNull(to);
        from.Validate();
        to.Validate();

        var fromLatitude = DegreesToRadians(from.Latitude);
        var toLatitude = DegreesToRadians(to.Latitude);
        var longitudeDelta = DegreesToRadians(to.Longitude - from.Longitude);
        var y = Math.Sin(longitudeDelta) * Math.Cos(toLatitude);
        var x = Math.Cos(fromLatitude) * Math.Sin(toLatitude) -
            Math.Sin(fromLatitude) * Math.Cos(toLatitude) * Math.Cos(longitudeDelta);
        var bearing = RadiansToDegrees(Math.Atan2(y, x));

        return (bearing + 360) % 360;
    }

    public static string FormatDms(GeoPoint point)
    {
        ArgumentNullException.ThrowIfNull(point);
        point.Validate();

        return $"{FormatAxis(point.Latitude, 'N', 'S')} {FormatAxis(point.Longitude, 'E', 'W')}";
    }

    private static string FormatAxis(double value, char positiveHemisphere, char negativeHemisphere)
    {
        var totalSeconds = (int)Math.Round(Math.Abs(value) * 3600, MidpointRounding.AwayFromZero);
        var degrees = totalSeconds / 3600;
        var minutes = totalSeconds % 3600 / 60;
        var seconds = totalSeconds % 60;
        var hemisphere = value < 0 ? negativeHemisphere : positiveHemisphere;

        return string.Create(
            CultureInfo.InvariantCulture,
            $"{degrees:00}°{minutes:00}′{seconds:00}″{hemisphere}");
    }

    private static double DegreesToRadians(double degrees) => degrees * Math.PI / 180;

    private static double RadiansToDegrees(double radians) => radians * 180 / Math.PI;
}
