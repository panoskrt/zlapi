namespace Zlapi.Domain.Wildlife;

public enum PresenceClass
{
    Unlikely,
    Possible,
    Likely,
    VeryLikely,
}

/// <summary>Species risk codes; <see cref="Rank"/> gives the "worst first" order used everywhere.</summary>
public static class RiskCodes
{
    public const string High = "high";
    public const string HighIfClose = "high_if_close";
    public const string Moderate = "moderate";
    public const string Rockfall = "rockfall";
    public const string Low = "low";

    private static readonly string[] Order = [High, HighIfClose, Moderate, Rockfall, Low];

    /// <summary>0 = worst. Unknown codes rank last.</summary>
    public static int Rank(string risk)
    {
        var i = Array.IndexOf(Order, risk);
        return i < 0 ? Order.Length : i;
    }

    /// <summary>Herd-zone risk rank (high &gt; moderate &gt; low &gt; none).</summary>
    public static int HerdRank(string? risk) => risk switch
    {
        High => 0,
        Moderate => 1,
        Low => 2,
        _ => 3,
    };
}

/// <summary>Species parameters from <c>species.json</c> needed for the presence model (§11.7).</summary>
public sealed record SpeciesModel(string Id, double MinAltM, double MaxAltM, IReadOnlySet<int> Months, double BaseLikelihood, string Risk);

public sealed record PresenceResult(string SpeciesId, double Score, PresenceClass Class, string Risk);

public static class WildlifePresence
{
    public const double AltitudeDecayM = 300;
    public const double OffSeasonFactor = 0.3;

    /// <summary>
    /// p = base × inRegion × altFactor × monthFactor, then the GBIF boost p + 0.1·log10(1 + records), capped at 1.
    /// A null altitude means "unknown" and gives altFactor 1.
    /// </summary>
    public static double Score(SpeciesModel s, bool inRegion, double? altM, int month, int? gbifRecordsInCell)
    {
        ArgumentNullException.ThrowIfNull(s);
        var p = s.BaseLikelihood * (inRegion ? 1 : 0) * AltFactor(s, altM) * (s.Months.Contains(month) ? 1 : OffSeasonFactor);
        if (gbifRecordsInCell is > 0 && p > 0)
        {
            p = Math.Min(1, p + (0.1 * Math.Log10(1 + gbifRecordsInCell.Value)));
        }

        return Math.Round(p, 3);
    }

    /// <summary>1 inside the band, decaying linearly to 0 within 300 m outside it.</summary>
    public static double AltFactor(SpeciesModel s, double? altM)
    {
        ArgumentNullException.ThrowIfNull(s);
        if (altM is not { } a || (a >= s.MinAltM && a <= s.MaxAltM))
        {
            return 1;
        }

        var outside = a < s.MinAltM ? s.MinAltM - a : a - s.MaxAltM;
        return Math.Max(0, 1 - (outside / AltitudeDecayM));
    }

    public static PresenceClass Classify(double p) => p switch
    {
        < 0.15 => PresenceClass.Unlikely,
        < 0.4 => PresenceClass.Possible,
        < 0.7 => PresenceClass.Likely,
        _ => PresenceClass.VeryLikely,
    };

    /// <summary>Drops <c>unlikely</c>, sorts by risk (worst first) then score (desc), then id.</summary>
    public static IReadOnlyList<PresenceResult> Rank(IEnumerable<PresenceResult> results) =>
        results.Where(r => r.Class != PresenceClass.Unlikely)
            .OrderBy(r => RiskCodes.Rank(r.Risk))
            .ThenByDescending(r => r.Score)
            .ThenBy(r => r.SpeciesId, StringComparer.Ordinal)
            .ToList();

    /// <summary>Is <paramref name="month"/> inside a season that may wrap the year end (e.g. 11 → 3)?</summary>
    public static bool InSeason(int month, int fromMonth, int toMonth) =>
        fromMonth <= toMonth ? month >= fromMonth && month <= toMonth : month >= fromMonth || month <= toMonth;
}
