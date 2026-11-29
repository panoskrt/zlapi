using System.Globalization;

namespace Zlapi.Domain.Geo;

public sealed record FormattedCoordinates(
    string Decimal,
    string Dms,
    double EgsaX,
    double EgsaY,
    string EgsaText,
    string UtmZone,
    double UtmE,
    double UtmN,
    string UtmText);

/// <summary>Coordinate formats for the Help screen (§11.8).</summary>
public static class CoordinateFormats
{
    private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    public static FormattedCoordinates Format(GeoPoint p)
    {
        var grid = Projections.ToGrid(p);
        var (zone, e, n) = Projections.ToUtm(p);
        var x = Math.Round(grid.X, MidpointRounding.AwayFromZero);
        var y = Math.Round(grid.Y, MidpointRounding.AwayFromZero);
        var ue = Math.Round(e, MidpointRounding.AwayFromZero);
        var un = Math.Round(n, MidpointRounding.AwayFromZero);
        var zoneText = zone.ToString(Inv) + "N";
        return new FormattedCoordinates(
            Decimal(p),
            Dms(p),
            x,
            y,
            $"X {Group(x)} · Y {Group(y)}",
            zoneText,
            ue,
            un,
            $"{zoneText} {Group(ue)} E {Group(un)} N");
    }

    /// <summary><c>40.08391, 22.36270</c>.</summary>
    public static string Decimal(GeoPoint p) =>
        string.Create(Inv, $"{Math.Round(p.Lat, 5):F5}, {Math.Round(p.Lon, 5):F5}");

    /// <summary><c>40°05′02″N 22°21′46″E</c>, rounded to the nearest second with carry.</summary>
    public static string Dms(GeoPoint p) => $"{DmsPart(p.Lat, 'N', 'S', 2)} {DmsPart(p.Lon, 'E', 'W', 2)}";

    /// <summary>Groups an integer number of metres in threes with spaces: 4438068 → "4 438 068".</summary>
    public static string Group(double metres)
    {
        var s = ((long)metres).ToString(Inv);
        var neg = s.StartsWith('-');
        if (neg)
        {
            s = s[1..];
        }

        var parts = new List<string>();
        for (var i = s.Length; i > 0; i -= 3)
        {
            parts.Insert(0, s[Math.Max(0, i - 3)..i]);
        }

        return (neg ? "-" : "") + string.Join(' ', parts);
    }

    private static string DmsPart(double value, char pos, char neg, int degWidth)
    {
        var hemi = value < 0 ? neg : pos;
        var totalSeconds = (long)Math.Round(Math.Abs(value) * 3600, MidpointRounding.AwayFromZero);
        var deg = totalSeconds / 3600;
        var min = totalSeconds % 3600 / 60;
        var sec = totalSeconds % 60;
        return string.Create(Inv, $"{deg.ToString(new string('0', degWidth), Inv)}°{min:00}′{sec:00}″{hemi}");
    }
}
