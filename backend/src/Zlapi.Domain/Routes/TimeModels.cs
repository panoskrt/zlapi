namespace Zlapi.Domain.Routes;

/// <summary>Hiking time models (§11.2). Moving time only; minutes.</summary>
public static class TimeModels
{
    /// <summary>Naismith: 60 · (km/5 + ascentM/600).</summary>
    public static double NaismithMin(double distanceKm, double ascentM) => 60 * ((distanceKm / 5) + (ascentM / 600));

    /// <summary>Tobler's hiking function: v = 6 · exp(−3.5 · |s + 0.05|) km/h, s = Δh/Δx.</summary>
    public static double ToblerSpeedKmh(double slope) => 6 * Math.Exp(-3.5 * Math.Abs(slope + 0.05));

    /// <summary>Minutes to cover <paramref name="dxM"/> horizontal metres with <paramref name="dhM"/> height change.</summary>
    public static double ToblerSegmentMin(double dxM, double dhM)
    {
        if (dxM <= 0)
        {
            return 0;
        }

        return 60 * (dxM / 1000) / ToblerSpeedKmh(dhM / dxM);
    }

    public static double CalibratedMin(double naismith, double tobler, double a, double b) => (a * naismith) + (b * tobler);

    /// <summary>Rounds minutes to the nearest 5 (display ranges).</summary>
    public static int RoundTo5(double minutes) => (int)(Math.Round(minutes / 5, MidpointRounding.AwayFromZero) * 5);
}
