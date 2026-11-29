namespace Zlapi.Domain.Weather;

/// <summary>
/// Sunrise/sunset from the NOAA solar position algorithm (accuracy ≈ 1 min at Greek latitudes).
/// Used for the helicopter outlook and the briefing's sunset so neither depends on an upstream call.
/// </summary>
public static class SolarCalculator
{
    /// <summary>Returns UTC sunrise and sunset for <paramref name="date"/> (civil date at the location), or null in polar day/night.</summary>
    public static (DateTimeOffset Sunrise, DateTimeOffset Sunset)? SunTimes(DateOnly date, double lat, double lon)
    {
        var jd = date.DayNumber + 1721425.5 + 0.5; // Julian day at 12:00 UTC
        var n = jd - 2451545.0 + 0.0008;
        var jStar = n - (lon / 360.0);
        var m = Normalize(357.5291 + (0.98560028 * jStar));
        var mRad = Deg2Rad(m);
        var c = (1.9148 * Math.Sin(mRad)) + (0.0200 * Math.Sin(2 * mRad)) + (0.0003 * Math.Sin(3 * mRad));
        var lambda = Deg2Rad(Normalize(m + c + 180 + 102.9372));
        var jTransit = 2451545.0 + jStar + (0.0053 * Math.Sin(mRad)) - (0.0069 * Math.Sin(2 * lambda));
        var sinDecl = Math.Sin(lambda) * Math.Sin(Deg2Rad(23.4397));
        var cosDecl = Math.Cos(Math.Asin(sinDecl));
        var cosH = (Math.Sin(Deg2Rad(-0.833)) - (Math.Sin(Deg2Rad(lat)) * sinDecl)) / (Math.Cos(Deg2Rad(lat)) * cosDecl);
        if (cosH is < -1 or > 1)
        {
            return null;
        }

        var h = Rad2Deg(Math.Acos(cosH));
        return (FromJulian(jTransit - (h / 360)), FromJulian(jTransit + (h / 360)));
    }

    /// <summary>True between sunrise and sunset at the location.</summary>
    public static bool IsDaylight(DateTimeOffset instant, double lat, double lon, TimeZoneInfo zone)
    {
        ArgumentNullException.ThrowIfNull(zone);
        var local = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(instant, zone).DateTime);
        var sun = SunTimes(local, lat, lon);
        return sun is { } s && instant >= s.Sunrise && instant < s.Sunset;
    }

    private static DateTimeOffset FromJulian(double jd)
    {
        var unixSeconds = (jd - 2440587.5) * 86400.0;
        return DateTimeOffset.FromUnixTimeMilliseconds((long)Math.Round(unixSeconds * 1000));
    }

    private static double Normalize(double deg) => ((deg % 360) + 360) % 360;

    private static double Deg2Rad(double d) => d * Math.PI / 180;

    private static double Rad2Deg(double r) => r * 180 / Math.PI;
}
