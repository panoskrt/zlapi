using Zlapi.Domain.Weather;

namespace Zlapi.Domain.Tests;

public sealed class WeatherMathGoldenTests
{
    [Fact]
    public void WindChill_Minus5C_30Kmh_IsMinus13() => WeatherMath.WindChillC(-5, 30).ShouldBe(-13.0, 0.1);

    [Fact]
    public void WindChill_Above10C_IsTemperature() => WeatherMath.WindChillC(12, 40).ShouldBe(12);

    [Fact]
    public void WindChill_CalmWind_IsTemperature() => WeatherMath.WindChillC(-5, 4).ShouldBe(-5);

    [Fact]
    public void LapseRate_1000MHigher_Is6_5CColder() => WeatherMath.LapseRateC(10, 1000, 2000).ShouldBe(3.5, 1e-9);

    [Theory]
    [InlineData(-6.5, 2918, 1918)]
    [InlineData(0, 2000, 2000)]
    [InlineData(3.25, 1500, 2000)]
    public void FreezingLevelFromTemp_UsesStandardLapseRate(double tempC, double altM, double expected) =>
        WeatherMath.FreezingLevelFromTemp(tempC, altM).ShouldBe(expected, 1e-9);

    [Theory]
    [InlineData(2500, 40, 2400, 60, 3000, 43.333)] // between levels
    [InlineData(2000, 40, 2400, 60, 3000, 40)] // below 750 hPa → clamp
    [InlineData(3200, 40, 2400, 60, 3000, 60)] // above 700 hPa → clamp
    [InlineData(2500, 40, 3000, 60, 3000, 60)] // degenerate heights → max
    public void PressureWind_Interpolation(double alt, double w750, double g750, double w700, double g700, double expected) =>
        WeatherMath.InterpolatePressureWind(alt, w750, g750, w700, g700).ShouldBe(expected, 0.01);

    [Fact]
    public void SummitWind_HighSummit_UsesPressureLevelsAndGustFactor()
    {
        var h = Hour(wind: 20, gust: 30, w700: 60, w750: 40, g700: 3000, g750: 2400);
        var (wind, gust) = WeatherMath.SummitWind(h, 2700, 2000, 1.4);
        wind.ShouldBe(50, 0.01);
        gust.ShouldBe(70, 0.01);
    }

    [Fact]
    public void SummitWind_LowSummit_Uses10MWind()
    {
        var h = Hour(wind: 20, gust: 30, w700: 60, w750: 40, g700: 3000, g750: 2400);
        var (wind, gust) = WeatherMath.SummitWind(h, 1800, 2000, 1.4);
        wind.ShouldBe(20);
        gust.ShouldBe(30);
    }

    [Theory]
    [InlineData(95, 70.0, 0, 70)]
    [InlineData(61, 70.0, 0, 0)]
    [InlineData(null, null, 600, 20)]
    [InlineData(99, 10.0, 1200, 40)]
    public void StormPct(int? code, double? prob, double cape, double expected) =>
        WeatherMath.StormPct(Hour(code: code, precipProb: prob, cape: cape), ScoringRules.Default.StormRules).ShouldBe(expected);

    internal static HourlyWeather Hour(
        int hour = 12,
        double? temp = 10,
        double? wind = 10,
        double? gust = 15,
        double? precip = 0,
        double? precipProb = 0,
        int? code = 1,
        double? cape = 0,
        double? fl = 4000,
        double? vis = 20000,
        double? w700 = null,
        double? w750 = null,
        double? g700 = null,
        double? g750 = null) =>
        new(new DateTimeOffset(2026, 7, 2, hour, 0, 0, TimeSpan.FromHours(3)), temp, wind, gust, precip, precipProb, code, cape, fl, vis, w700, w750, g700, g750);
}

public sealed class SummitScoringTests
{
    private const double Alt = 2918;
    private static readonly ScoringRules R = ScoringRules.Default;

    private static List<HourlyWeather> Day(Func<int, HourlyWeather> hour) => Enumerable.Range(8, 9).Select(hour).ToList();

    private static SummitEvaluation Eval(Func<int, HourlyWeather> hour, FireDangerLevel fire = FireDangerLevel.Low) =>
        SummitScoring.Evaluate(Day(hour), Alt, fire, R);

    [Fact]
    public void PerfectDay_Is100Go_FullBestWindow()
    {
        var e = Eval(h => WeatherMathGoldenTests.Hour(h));

        e.Score.ShouldBe(100);
        e.Verdict.ShouldBe(WeatherVerdict.Go);
        e.Headline.ShouldBe("summit.good_conditions");
        e.Factors.Select(f => f.Code).ShouldBe(FactorCodes.All);
        e.BestWindow.ShouldNotBeNull();
        e.BestWindow.Value.Start.Hour.ShouldBe(8);
        e.BestWindow.Value.End.Hour.ShouldBe(17);
        e.Hours.Count.ShouldBe(9);
        e.FirstBadHour.ShouldBeNull();
    }

    [Theory]
    [InlineData("freezing_level", 3100, FactorStatus.Caution, 10)] // within 300 m above the summit
    [InlineData("freezing_level", 2900, FactorStatus.Bad, 25)] // below the summit
    [InlineData("freezing_level", 3300, FactorStatus.Ok, 0)]
    [InlineData("wind_chill", -11, FactorStatus.Caution, 15)]
    [InlineData("wind_chill", -21, FactorStatus.Bad, 30)]
    [InlineData("gusts", 51, FactorStatus.Caution, 15)]
    [InlineData("gusts", 71, FactorStatus.Bad, 35)]
    [InlineData("gusts", 50, FactorStatus.Ok, 0)]
    [InlineData("storm", 21, FactorStatus.Caution, 20)]
    [InlineData("storm", 41, FactorStatus.Bad, 40)]
    [InlineData("visibility", 999, FactorStatus.Caution, 5)]
    [InlineData("visibility", 199, FactorStatus.Bad, 15)]
    [InlineData("precip", 1.1, FactorStatus.Caution, 5)]
    [InlineData("precip", 5.1, FactorStatus.Bad, 15)]
    public void EveryPenaltyRow(string code, double worst, FactorStatus status, int penalty)
    {
        // Worst value at 12:00 only; other hours benign. Wind chill uses temp with a 1 km/h breeze (no chill).
        var e = Eval(h => h != 12 ? WeatherMathGoldenTests.Hour(h) : code switch
        {
            "freezing_level" => WeatherMathGoldenTests.Hour(h, fl: worst),
            "wind_chill" => WeatherMathGoldenTests.Hour(h, temp: worst, wind: 1, gust: 2),
            "gusts" => WeatherMathGoldenTests.Hour(h, gust: worst),
            "storm" => WeatherMathGoldenTests.Hour(h, code: 95, precipProb: worst),
            "visibility" => WeatherMathGoldenTests.Hour(h, vis: worst),
            _ => WeatherMathGoldenTests.Hour(h, precip: worst),
        });

        var f = e.Factors.Single(x => x.Code == code);
        f.Status.ShouldBe(status);
        f.Penalty.ShouldBe(penalty);
        f.Value.ShouldBe(Math.Round(worst, 1));
        e.Score.ShouldBe(100 - penalty);
    }

    [Theory]
    [InlineData(FireDangerLevel.Moderate, FactorStatus.Ok, 0)]
    [InlineData(FireDangerLevel.High, FactorStatus.Caution, 10)]
    [InlineData(FireDangerLevel.VeryHigh, FactorStatus.Bad, 20)]
    [InlineData(FireDangerLevel.Extreme, FactorStatus.Bad, 40)]
    [InlineData(FireDangerLevel.Unavailable, FactorStatus.Unknown, 0)]
    public void FireRows(FireDangerLevel level, FactorStatus status, int penalty)
    {
        var e = Eval(h => WeatherMathGoldenTests.Hour(h), level);
        var f = e.Factors.Single(x => x.Code == "fire");
        f.Status.ShouldBe(status);
        f.Penalty.ShouldBe(penalty);
    }

    [Fact]
    public void HardStop_Storm_IsNoGoWhateverTheScore()
    {
        var e = Eval(h => h == 14 ? WeatherMathGoldenTests.Hour(h, code: 95, precipProb: 51) : WeatherMathGoldenTests.Hour(h));
        e.Score.ShouldBe(60);
        e.Verdict.ShouldBe(WeatherVerdict.NoGo);
        e.Headline.ShouldBe("summit.thunderstorms");
    }

    [Fact]
    public void HardStop_Gusts() =>
        Eval(h => WeatherMathGoldenTests.Hour(h, gust: 91)).Verdict.ShouldBe(WeatherVerdict.NoGo);

    [Fact]
    public void HardStop_ExtremeFire()
    {
        var e = Eval(h => WeatherMathGoldenTests.Hour(h), FireDangerLevel.Extreme);
        e.Verdict.ShouldBe(WeatherVerdict.NoGo);
        e.Headline.ShouldBe("summit.extreme_fire");
        e.BestWindow.ShouldBeNull(); // fire is bad all day
    }

    [Theory]
    [InlineData(70, WeatherVerdict.Go)]
    [InlineData(69, WeatherVerdict.Caution)]
    [InlineData(45, WeatherVerdict.Caution)]
    [InlineData(44, WeatherVerdict.NoGo)]
    public void VerdictThresholds_FromRules(int score, WeatherVerdict expected)
    {
        // Build penalties summing to 100 - score with a custom rule set that has a single tunable factor.
        var rules = R with { Precip = new PenaltyPair(1, 100 - score, 999, 100) };
        var e = SummitScoring.Evaluate(Day(h => WeatherMathGoldenTests.Hour(h, precip: 2)), Alt, FireDangerLevel.Low, rules);
        e.Score.ShouldBe(score);
        e.Verdict.ShouldBe(expected);
    }

    [Fact]
    public void MissingData_IsUnknown_WithWarning_AndNoPenalty()
    {
        var e = Eval(h => WeatherMathGoldenTests.Hour(h, vis: null, fl: null));
        e.Factors.Single(f => f.Code == "visibility").Status.ShouldBe(FactorStatus.Unknown);
        e.Factors.Single(f => f.Code == "freezing_level").Penalty.ShouldBe(0);
        e.Warnings.ShouldBe(["factor.unknown.freezing_level", "factor.unknown.visibility"]);
        e.Score.ShouldBe(100);
    }

    [Fact]
    public void BestWindow_LongestRunOfAtLeastTwoGoodHours()
    {
        // Bad at 10 and 13 → runs 8–9 (2h), 11–12 (2h), 14–16 (3h) → 14:00–17:00.
        var e = Eval(h => h is 10 or 13 ? WeatherMathGoldenTests.Hour(h, gust: 80) : WeatherMathGoldenTests.Hour(h));
        e.BestWindow!.Value.Start.Hour.ShouldBe(14);
        e.BestWindow.Value.End.Hour.ShouldBe(17);
        e.FirstBadHour!.Value.Hour.ShouldBe(10);
    }

    [Fact]
    public void BestWindow_NullWhenNoTwoConsecutiveGoodHours()
    {
        var e = Eval(h => h % 2 == 0 ? WeatherMathGoldenTests.Hour(h, gust: 80) : WeatherMathGoldenTests.Hour(h));
        e.BestWindow.ShouldBeNull();
    }

    [Fact]
    public void BestWindow_TiesPickEarliest()
    {
        var e = Eval(h => h is 10 or 13 or 16 ? WeatherMathGoldenTests.Hour(h, gust: 80) : WeatherMathGoldenTests.Hour(h));
        e.BestWindow!.Value.Start.Hour.ShouldBe(8);
    }

    [Theory]
    [InlineData(new[] { "freezing_level", "wind_chill" }, "summit.marginal_ice_wind")]
    [InlineData(new[] { "storm", "gusts" }, "summit.marginal_storm_wind")]
    [InlineData(new[] { "storm" }, "summit.storm_risk")]
    [InlineData(new[] { "gusts" }, "summit.windy_cold")]
    [InlineData(new[] { "freezing_level" }, "summit.icy")]
    [InlineData(new[] { "visibility" }, "summit.poor_visibility_wet")]
    [InlineData(new[] { "fire" }, "summit.fire_danger")]
    [InlineData(new[] { "precip", "visibility" }, "summit.poor_visibility_wet")]
    public void Headline_Rules(string[] penalized, string expected)
    {
        var factors = FactorCodes.All.Select((c, i) => new FactorResult(c, 0, "", FactorStatus.Ok, penalized.Contains(c) ? 40 - (Array.IndexOf(penalized, c) * 5) : 0)).ToList();
        SummitScoring.Headline(factors, null, false, R.Headlines).ShouldBe(expected);
    }

    [Fact]
    public void Headline_ClimatologyAndHardStopsWin()
    {
        var none = FactorCodes.All.Select(c => new FactorResult(c, 0, "", FactorStatus.Ok, 0)).ToList();
        SummitScoring.Headline(none, null, true, R.Headlines).ShouldBe("summit.seasonal_outlook");
        SummitScoring.Headline(none, "gusts", false, R.Headlines).ShouldBe("summit.dangerous_wind");
    }

    [Fact]
    public void Headline_FallsBackToDefault()
    {
        var factors = FactorCodes.All.Select(c => new FactorResult(c, 0, "", FactorStatus.Ok, c is "wind_chill" or "precip" ? 10 : 0)).ToList();
        var rules = R.Headlines.Where(h => !h.When.StartsWith("top1", StringComparison.Ordinal)).ToList();
        SummitScoring.Headline(factors, null, false, rules).ShouldBe("summit.mixed_conditions");
    }

    [Fact]
    public void ForecastRules_StaleAndHorizon()
    {
        var now = new DateTimeOffset(2026, 7, 1, 12, 0, 0, TimeSpan.Zero);
        ForecastRules.IsStale(now, now.AddHours(-6), 6).ShouldBeFalse();
        ForecastRules.IsStale(now, now.AddHours(-6.01), 6).ShouldBeTrue();
        ForecastRules.IsStale(now, null, 6).ShouldBeFalse();
        ForecastRules.BeyondHorizon(new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 14), 14).ShouldBeFalse();
        ForecastRules.BeyondHorizon(new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 15), 14).ShouldBeTrue();
    }
}

public sealed class SolarCalculatorTests
{
    // Reference: astral 3.2 (NOAA algorithm), see test file history for the command used.
    [Theory]
    [InlineData(37.9838, 23.7275, 2026, 6, 21, "2026-06-21T03:03:01Z", "2026-06-21T17:50:45Z")]
    [InlineData(40.08571, 22.35861, 2026, 7, 2, "2026-07-02T03:05:52Z", "2026-07-02T18:03:13Z")]
    [InlineData(35.5138, 24.0180, 2026, 12, 21, "2026-12-21T05:29:31Z", "2026-12-21T15:14:24Z")]
    public void SunTimes_MatchReferenceWithin2Min(double lat, double lon, int y, int m, int d, string rise, string set)
    {
        var s = SolarCalculator.SunTimes(new DateOnly(y, m, d), lat, lon)!.Value;
        (s.Sunrise - DateTimeOffset.Parse(rise, System.Globalization.CultureInfo.InvariantCulture)).Duration().ShouldBeLessThan(TimeSpan.FromMinutes(2));
        (s.Sunset - DateTimeOffset.Parse(set, System.Globalization.CultureInfo.InvariantCulture)).Duration().ShouldBeLessThan(TimeSpan.FromMinutes(2));
    }

    [Fact]
    public void IsDaylight()
    {
        var athens = TimeZoneInfo.FindSystemTimeZoneById("Europe/Athens");
        SolarCalculator.IsDaylight(new DateTimeOffset(2026, 7, 2, 12, 0, 0, TimeSpan.FromHours(3)), 40.08, 22.36, athens).ShouldBeTrue();
        SolarCalculator.IsDaylight(new DateTimeOffset(2026, 7, 2, 23, 0, 0, TimeSpan.FromHours(3)), 40.08, 22.36, athens).ShouldBeFalse();
        SolarCalculator.IsDaylight(new DateTimeOffset(2026, 7, 2, 5, 0, 0, TimeSpan.FromHours(3)), 40.08, 22.36, athens).ShouldBeFalse();
    }
}
