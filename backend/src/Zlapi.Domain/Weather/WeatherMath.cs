namespace Zlapi.Domain.Weather;

/// <summary>Weather formulas (§11.4).</summary>
public static class WeatherMath
{
    /// <summary>Environment Canada wind chill; equals T unless T ≤ 10 °C and V ≥ 4.8 km/h.</summary>
    public static double WindChillC(double tempC, double windKmh)
    {
        if (tempC > 10 || windKmh < 4.8)
        {
            return tempC;
        }

        var v016 = Math.Pow(windKmh, 0.16);
        return 13.12 + (0.6215 * tempC) - (11.37 * v016) + (0.3965 * tempC * v016);
    }

    /// <summary>Standard lapse rate: T(z2) = T(z1) − 6.5 · (z2 − z1)/1000. Only for altitudes other than the summit.</summary>
    public static double LapseRateC(double tempC, double fromAltM, double toAltM) => tempC - (6.5 * (toAltM - fromAltM) / 1000);

    /// <summary>
    /// Freezing level estimated from the temperature at <paramref name="altM"/> with the standard lapse rate
    /// (6.5 °C/km): altM + T / 6.5 × 1000. Used only when the forecast has no freezing-level field (MET Norway).
    /// </summary>
    public static double FreezingLevelFromTemp(double tempC, double altM) => altM + (tempC / 6.5 * 1000);

    /// <summary>
    /// Linear interpolation of pressure-level wind at <paramref name="altM"/> by geopotential height,
    /// clamped to the nearer level outside the 750–700 hPa span.
    /// </summary>
    public static double InterpolatePressureWind(double altM, double wind750, double gph750, double wind700, double gph700)
    {
        if (gph700 <= gph750)
        {
            return Math.Max(wind750, wind700);
        }

        var t = Math.Clamp((altM - gph750) / (gph700 - gph750), 0, 1);
        return wind750 + (t * (wind700 - wind750));
    }

    /// <summary>
    /// Summit wind: for summits ≥ the configured altitude, max(10 m wind, interpolated pressure-level wind); else 10 m wind.
    /// Gusts: max(10 m gusts, summit wind × gust factor).
    /// </summary>
    public static (double Wind, double Gust) SummitWind(HourlyWeather h, double summitAltM, double pressureFromAltM, double gustFactor)
    {
        ArgumentNullException.ThrowIfNull(h);
        var wind = h.Wind10mKmh ?? 0;
        if (summitAltM >= pressureFromAltM && h.Wind750Kmh is { } w750 && h.Wind700Kmh is { } w700
            && h.Gph750M is { } g750 && h.Gph700M is { } g700)
        {
            wind = Math.Max(wind, InterpolatePressureWind(summitAltM, w750, g750, w700, g700));
        }

        var gust = Math.Max(h.Gust10mKmh ?? 0, wind * gustFactor);
        return (wind, gust);
    }

    /// <summary>Storm probability: max(precip probability if thunder code else 0, CAPE-based floor).</summary>
    public static double StormPct(HourlyWeather h, StormRules rules)
    {
        ArgumentNullException.ThrowIfNull(h);
        ArgumentNullException.ThrowIfNull(rules);
        var thunder = h.WeatherCode is { } code && rules.ThunderCodes.Contains(code) ? h.PrecipProbabilityPct ?? 0 : 0;
        var cape = h.CapeJkg ?? 0;
        var capePct = cape >= rules.CapeHigh ? rules.CapeHighPct : cape >= rules.CapeMid ? rules.CapeMidPct : 0;
        return Math.Max(thunder, capePct);
    }
}
