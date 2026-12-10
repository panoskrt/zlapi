namespace Zlapi.Domain.Weather;

/// <summary>
/// Seasonal outlook beyond the forecast horizon (§11.5): p10/p50/p90 of the daily maximum temperature and the daily
/// maximum wind over the same calendar date ±<see cref="WindowDays"/> days in every year from <see cref="FirstYear"/>
/// to <see cref="LastYear"/>. The daily values come live from the Open-Meteo archive (ERA5); nothing is precomputed.
/// </summary>
public static class ClimatologyRules
{
    public const int FirstYear = 2005;
    public const int LastYear = 2024;
    public const int WindowDays = 7;

    private static readonly double[] Quantiles = [0.1, 0.5, 0.9];

    /// <summary>
    /// One date range per year: the same calendar date ±<see cref="WindowDays"/> days. 29 February maps to 28 February
    /// in common years. Ranges may cross into the neighbouring year.
    /// </summary>
    public static IReadOnlyList<(DateOnly Start, DateOnly End)> Windows(DateOnly date)
    {
        var windows = new List<(DateOnly, DateOnly)>(LastYear - FirstYear + 1);
        for (var year = FirstYear; year <= LastYear; year++)
        {
            var day = Math.Min(date.Day, DateTime.DaysInMonth(year, date.Month));
            var centre = new DateOnly(year, date.Month, day);
            windows.Add((centre.AddDays(-WindowDays), centre.AddDays(WindowDays)));
        }

        return windows;
    }

    /// <summary>
    /// p10, p50, p90 with linear interpolation between order statistics (Hyndman–Fan type 7), rounded to 0.1.
    /// Null when there are no values.
    /// </summary>
    public static IReadOnlyList<double>? Percentiles(IEnumerable<double> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        var sorted = values.Where(double.IsFinite).Order().ToArray();
        if (sorted.Length == 0)
        {
            return null;
        }

        return Quantiles.Select(q =>
        {
            var h = (sorted.Length - 1) * q;
            var lo = (int)Math.Floor(h);
            var hi = Math.Min(lo + 1, sorted.Length - 1);
            return Math.Round(sorted[lo] + ((h - lo) * (sorted[hi] - sorted[lo])), 1, MidpointRounding.AwayFromZero);
        }).ToList();
    }
}
