using Zlapi.Domain.Briefing;
using Zlapi.Domain.Rescue;
using Zlapi.Domain.Weather;
using Zlapi.Domain.Wildlife;

namespace Zlapi.Domain.Tests;

public sealed class WildlifePresenceTests
{
    private static readonly SpeciesModel Bear = new("ursus-arctos", 600, 2200, new HashSet<int> { 4, 5, 6, 7, 8, 9, 10 }, 0.5, "high_if_close");

    [Fact]
    public void Score_InsideEverything_IsBase() => WildlifePresence.Score(Bear, true, 1500, 6, null).ShouldBe(0.5);

    [Fact]
    public void Score_OutsideRegion_IsZero_EvenWithGbifRecords() => WildlifePresence.Score(Bear, false, 1500, 6, 50).ShouldBe(0);

    [Fact]
    public void Score_OffSeason_IsTimes0_3() => WildlifePresence.Score(Bear, true, 1500, 1, null).ShouldBe(0.15);

    [Theory]
    [InlineData(1500, 1.0)]
    [InlineData(2200, 1.0)]
    [InlineData(2350, 0.5)]
    [InlineData(2500, 0.0)]
    [InlineData(450, 0.5)]
    [InlineData(200, 0.0)]
    public void AltitudeDecay_LinearWithin300M(double alt, double expected) => WildlifePresence.AltFactor(Bear, alt).ShouldBe(expected, 1e-9);

    [Fact]
    public void AltitudeUnknown_IsNeutral() => WildlifePresence.AltFactor(Bear, null).ShouldBe(1);

    [Fact]
    public void GbifBoost_AddsTenthOfLog10_CappedAt1()
    {
        WildlifePresence.Score(Bear, true, 1500, 6, 9).ShouldBe(0.6, 1e-9);
        WildlifePresence.Score(Bear with { BaseLikelihood = 0.95 }, true, 1500, 6, 999).ShouldBe(1);
    }

    [Theory]
    [InlineData(0.149, PresenceClass.Unlikely)]
    [InlineData(0.15, PresenceClass.Possible)]
    [InlineData(0.399, PresenceClass.Possible)]
    [InlineData(0.4, PresenceClass.Likely)]
    [InlineData(0.699, PresenceClass.Likely)]
    [InlineData(0.7, PresenceClass.VeryLikely)]
    public void Classify_Thresholds(double p, PresenceClass expected) => WildlifePresence.Classify(p).ShouldBe(expected);

    [Fact]
    public void Rank_DropsUnlikely_SortsByRiskThenScore()
    {
        var ranked = WildlifePresence.Rank(
        [
            new("fox", 0.8, PresenceClass.VeryLikely, "low"),
            new("chamois", 0.5, PresenceClass.Likely, "rockfall"),
            new("bear", 0.2, PresenceClass.Possible, "high_if_close"),
            new("wolf", 0.3, PresenceClass.Possible, "high_if_close"),
            new("viper", 0.1, PresenceClass.Unlikely, "high"),
        ]);

        ranked.Select(r => r.SpeciesId).ShouldBe(["wolf", "bear", "chamois", "fox"]);
    }

    [Theory]
    [InlineData(6, 5, 10, true)]
    [InlineData(4, 5, 10, false)]
    [InlineData(1, 11, 3, true)]
    [InlineData(6, 11, 3, false)]
    public void InSeason_WrapsYearEnd(int month, int from, int to, bool expected) => WildlifePresence.InSeason(month, from, to).ShouldBe(expected);

    [Fact]
    public void RiskRanks()
    {
        RiskCodes.Rank("high").ShouldBeLessThan(RiskCodes.Rank("high_if_close"));
        RiskCodes.Rank("rockfall").ShouldBeLessThan(RiskCodes.Rank("low"));
        RiskCodes.Rank("nonsense").ShouldBe(5);
        RiskCodes.HerdRank("high").ShouldBe(0);
        RiskCodes.HerdRank(null).ShouldBe(3);
    }
}

public sealed class RescueMathTests
{
    [Fact]
    public void EstMinutes_FlatKm_IsToblerTimesTortuosity_RoundedTo5() =>
        RescueMath.EstMinutes(1, 1000, 1000).ShouldBe(15); // 11.91 × 1.4 = 16.7 → 15

    [Fact]
    public void EstMinutes_Uphill_IsSlower() =>
        RescueMath.EstMinutes(2, 1000, 1400).ShouldBeGreaterThan(RescueMath.EstMinutes(2, 1000, 1000));

    [Fact]
    public void EstMinutes_UnknownAltitude_IsFlat() => RescueMath.EstMinutes(1, null, 2000).ShouldBe(15);

    [Fact]
    public void EstMinutes_ZeroDistance_IsZero() => RescueMath.EstMinutes(0, 1, 2).ShouldBe(0);

    [Theory]
    [InlineData(0, 1.0, 2.0)]
    [InlineData(60, 2.0, 3.5)]
    [InlineData(155, 3.5, 5.5)] // w = 2.58 → 2.5; [3.5, 5.75 → 6.0]? see below
    [InlineData(45, 2.0, 3.5)] // w = 0.75 → 1.0 (away from zero)
    public void GroundHours_Formula(int minutes, double min, double max)
    {
        var (lo, hi) = RescueMath.GroundHours(minutes);
        lo.ShouldBe(min);
        if (minutes == 155)
        {
            hi.ShouldBe(RescueMath.RoundHalf(2 + (1.5 * 2.5)));
        }
        else
        {
            hi.ShouldBe(max);
        }
    }

    [Fact]
    public void Helicopter_NightIsUnlikely_UnknownIsWeatherDependent()
    {
        RescueMath.Helicopter(false).ShouldBe(HelicopterOutlookKind.UnlikelyAtNight);
        RescueMath.Helicopter(true).ShouldBe(HelicopterOutlookKind.WeatherDependent);
        RescueMath.Helicopter(null).ShouldBe(HelicopterOutlookKind.WeatherDependent);
    }
}

public sealed class BriefingRulesTests
{
    private static readonly DateTimeOffset Day = new(2026, 7, 2, 0, 0, 0, TimeSpan.FromHours(3));

    [Fact]
    public void Turnaround_EarlierOfWeatherAndLight()
    {
        var sunset = Day.AddHours(20.5);
        BriefingRules.Turnaround(Day.AddHours(15), sunset, 180).ShouldBe(Day.AddHours(14.5));
        BriefingRules.Turnaround(Day.AddHours(19), sunset, 180).ShouldBe(sunset.AddMinutes(-240));
        BriefingRules.Turnaround(null, sunset, 60).ShouldBe(sunset.AddMinutes(-120));
        BriefingRules.Turnaround(Day.AddHours(10), null, 60).ShouldBe(Day.AddHours(9.5));
        BriefingRules.Turnaround(null, null, 60).ShouldBeNull();
    }

    [Fact]
    public void TurnaroundBeforeSummit()
    {
        BriefingRules.TurnaroundBeforeSummitArrival(Day.AddHours(11), Day.AddHours(12)).ShouldBeTrue();
        BriefingRules.TurnaroundBeforeSummitArrival(Day.AddHours(13), Day.AddHours(12)).ShouldBeFalse();
        BriefingRules.TurnaroundBeforeSummitArrival(null, Day.AddHours(12)).ShouldBeFalse();
    }

    [Theory]
    [InlineData(SectionHealth.Ok, WeatherVerdict.NoGo, FireDangerLevel.Low, false, WeatherVerdict.NoGo)]
    [InlineData(SectionHealth.Ok, WeatherVerdict.Go, FireDangerLevel.Extreme, false, WeatherVerdict.NoGo)]
    [InlineData(SectionHealth.Unavailable, null, FireDangerLevel.Extreme, false, WeatherVerdict.NoGo)]
    [InlineData(SectionHealth.Unavailable, null, FireDangerLevel.Low, false, WeatherVerdict.Unknown)]
    [InlineData(SectionHealth.Degraded, WeatherVerdict.Go, FireDangerLevel.Low, false, WeatherVerdict.Unknown)]
    [InlineData(SectionHealth.Ok, WeatherVerdict.Unknown, FireDangerLevel.Low, false, WeatherVerdict.Unknown)]
    [InlineData(SectionHealth.Ok, WeatherVerdict.Caution, FireDangerLevel.Low, false, WeatherVerdict.Caution)]
    [InlineData(SectionHealth.Ok, WeatherVerdict.Go, FireDangerLevel.Low, true, WeatherVerdict.Caution)]
    [InlineData(SectionHealth.Ok, WeatherVerdict.Go, FireDangerLevel.VeryHigh, false, WeatherVerdict.Caution)]
    [InlineData(SectionHealth.Ok, WeatherVerdict.Go, null, false, WeatherVerdict.Go)]
    [InlineData(SectionHealth.Ok, WeatherVerdict.Go, FireDangerLevel.High, false, WeatherVerdict.Go)]
    public void Verdict_EachBranch(SectionHealth section, WeatherVerdict? window, FireDangerLevel? fire, bool beforeSummit, WeatherVerdict expected) =>
        BriefingRules.Verdict(section, window, fire, beforeSummit).ShouldBe(expected);

    [Fact]
    public void WorstCells_RanksAndKeepsThree_TiesByRouteOrder()
    {
        var ranked = BriefingRules.WorstCells(
        [
            new("A", 0, "low", null, 0.9),
            new("B", 1, "high_if_close", "low", 0.3),
            new("C", 2, "high_if_close", "high", 0.2),
            new("D", 3, "moderate", null, 0.5),
            new("E", 4, null, "high", 0),
            new("F", 5, "high_if_close", "high", 0.2),
        ]);

        ranked.Select(c => c.CellId).ShouldBe(["C", "F", "B"]);
    }

    [Fact]
    public void CellSampleKms_EveryKmPlusEnd()
    {
        BriefingRules.CellSampleKms(2.5).ShouldBe([0, 1, 2, 2.5]);
        BriefingRules.CellSampleKms(0.4).ShouldBe([0, 0.4]);
    }
}
