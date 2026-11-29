using Zlapi.Domain.Routes;

namespace Zlapi.Domain.Rescue;

public enum HelicopterOutlookKind
{
    WeatherDependent,
    UnlikelyAtNight,
}

/// <summary>Rescue context heuristics (§11.8; provisional, H5).</summary>
public static class RescueMath
{
    public const double Tortuosity = 1.4;

    /// <summary>Tobler time along the straight line × 1.4, rounded to 5 min. Unknown altitudes count as flat.</summary>
    public static int EstMinutes(double distanceKm, double? fromAltM, double? toAltM)
    {
        var dx = distanceKm * 1000;
        if (dx <= 0)
        {
            return 0;
        }

        var dh = fromAltM is { } a && toAltM is { } b ? b - a : 0;
        return TimeModels.RoundTo5(TimeModels.ToblerSegmentMin(dx, dh) * Tortuosity);
    }

    /// <summary>[1 + w, 2 + 1.5·w] hours, w = minutes to the nearest roadhead / 60 rounded to 0.5 h; results rounded to 0.5 h.</summary>
    public static (double Min, double Max) GroundHours(int minutesToRoadhead)
    {
        var w = RoundHalf(minutesToRoadhead / 60.0);
        return (RoundHalf(1 + w), RoundHalf(2 + (1.5 * w)));
    }

    public static HelicopterOutlookKind Helicopter(bool? daylight) =>
        daylight == false ? HelicopterOutlookKind.UnlikelyAtNight : HelicopterOutlookKind.WeatherDependent;

    public static double RoundHalf(double hours) => Math.Round(hours * 2, MidpointRounding.AwayFromZero) / 2;
}
