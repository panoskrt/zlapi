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

public sealed record PresenceResult(string SpeciesId, double Score, PresenceClass Class, string Risk);

public static class WildlifePresence
{
    /// <summary>
    /// Presence comes only from live GBIF records near the cell (§11.7): no records → 0 (unlikely, omitted),
    /// otherwise p = min(1, 0.15 + 0.25·log10(records)). 1 record → possible, 10 → likely, ≥ 200 → very likely.
    /// </summary>
    public static double Score(int gbifRecordsNearby) =>
        gbifRecordsNearby <= 0 ? 0 : Math.Round(Math.Min(1, 0.15 + (0.25 * Math.Log10(gbifRecordsNearby))), 3);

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
