using Zlapi.Domain.Geo;
using Zlapi.Domain.Routes;

namespace Zlapi.Domain.Tests;

public sealed class TimeModelGoldenTests
{
    [Fact]
    public void Naismith_10Km_600M_Is180Min() => TimeModels.NaismithMin(10, 600).ShouldBe(180, 1e-9);

    [Fact]
    public void Tobler_Flat_Is5036Kmh() => TimeModels.ToblerSpeedKmh(0).ShouldBe(5.036, 0.01);

    [Fact]
    public void Tobler_Minus5Percent_Is6Kmh() => TimeModels.ToblerSpeedKmh(-0.05).ShouldBe(6.0, 1e-9);

    [Fact]
    public void ToblerSegment_1KmFlat_IsAbout11_9Min() => TimeModels.ToblerSegmentMin(1000, 0).ShouldBe(60 / 5.0363, 0.01);

    [Fact]
    public void ToblerSegment_ZeroLength_IsZero() => TimeModels.ToblerSegmentMin(0, 10).ShouldBe(0);

    [Fact]
    public void Calibrated_IsWeightedSum() => TimeModels.CalibratedMin(100, 200, 0.25, 0.75).ShouldBe(175);

    [Theory]
    [InlineData(312.4, 310)]
    [InlineData(312.5, 315)]
    [InlineData(317.6, 320)]
    public void RoundTo5(double v, int expected) => TimeModels.RoundTo5(v).ShouldBe(expected);
}

public sealed class GradingTests
{
    [Theory]
    [InlineData(0, SteepnessBand.Lt10)]
    [InlineData(9.99, SteepnessBand.Lt10)]
    [InlineData(10, SteepnessBand.From10To25)]
    [InlineData(-24.9, SteepnessBand.From10To25)]
    [InlineData(25, SteepnessBand.From25To40)]
    [InlineData(39.99, SteepnessBand.From25To40)]
    [InlineData(40, SteepnessBand.Gt40)]
    [InlineData(-75, SteepnessBand.Gt40)]
    public void BandFor_IsHalfOpen(double grade, SteepnessBand expected) => Grading.BandFor(grade).ShouldBe(expected);

    [Theory]
    [InlineData(60, 1000, "T5")]
    [InlineData(59.9, 1000, "T4")]
    [InlineData(45, 1000, "T4")]
    [InlineData(30, 2500, "T4")]
    [InlineData(30, 2499, "T3")]
    [InlineData(44.9, 2000, "T3")]
    [InlineData(15, 0, "T2")]
    [InlineData(14.9, 3000, "T1")]
    public void GradeFor_EveryRow(double maxGrade, double maxAlt, string expected) =>
        Grading.GradeFor(maxGrade, maxAlt, Grading.DefaultRules).ShouldBe(expected);

    [Fact]
    public void GradeFor_NeverAssignsT6() =>
        Grading.GradeFor(90, 3000, [new GradeRule("T6", 80, null), new GradeRule("T1", 0, null)]).ShouldBe("T5");

    [Fact]
    public void GradeFor_NoRuleMatches_IsT1() => Grading.GradeFor(5, 100, [new GradeRule("T3", 30, null)]).ShouldBe("T1");
}

public sealed class RouteAnalyzerTests
{
    private static readonly GeoPoint Start = new(40.0, 22.0);

    /// <summary>A due-north line of the given length with points every 10 m.</summary>
    private static List<GeoPoint> NorthLine(double lengthM)
    {
        var pts = new List<GeoPoint>();
        var g0 = Projections.ToGrid(Start);
        for (var d = 0.0; d <= lengthM + 1e-6; d += 10)
        {
            pts.Add(Projections.ToGeo(new GridPoint(g0.X, g0.Y + d)));
        }

        return pts;
    }

    private static RouteResult Analyze(double lengthM, Func<double, double> altAt, CalibratedModel? calibrated = null)
    {
        var (prepared, error) = RoutePreparation.Prepare(NorthLine(lengthM));
        error.ShouldBe(RouteError.None);
        var elevations = prepared!.SampleDistanceM.Select(altAt).ToList();
        return RouteAnalyzer.Analyze(prepared, elevations, Grading.DefaultRules, calibrated);
    }

    [Fact]
    public void Prepare_SimplifiesStraightLineToTwoPoints_AndResamplesEvery25M()
    {
        var (prepared, error) = RoutePreparation.Prepare(NorthLine(1000));

        error.ShouldBe(RouteError.None);
        prepared!.InputPoints.ShouldBe(101);
        prepared.Simplified.Count.ShouldBe(2);
        prepared.DistanceKm.ShouldBe(1.0, 0.002);
        prepared.Samples.Count.ShouldBe(41);
        prepared.SampleDistanceM[1].ShouldBe(25, 0.1);
        prepared.SampleDistanceM[^1].ShouldBe(prepared.DistanceKm * 1000, 1e-6);
    }

    [Fact]
    public void Prepare_KeepsCornerBeyondTolerance()
    {
        var g0 = Projections.ToGrid(Start);
        var pts = new[] { g0, new GridPoint(g0.X, g0.Y + 500), new GridPoint(g0.X + 500, g0.Y + 500) }.Select(Projections.ToGeo).ToList();

        var (prepared, _) = RoutePreparation.Prepare(pts);

        prepared!.Simplified.Count.ShouldBe(3);
        prepared.DistanceKm.ShouldBe(1.0, 0.002);
    }

    [Theory]
    [InlineData(RouteError.TooShort)]
    [InlineData(RouteError.OutOfArea)]
    [InlineData(RouteError.TooLarge)]
    [InlineData(RouteError.TooLong)]
    [InlineData(RouteError.Malformed)]
    public void Prepare_RejectsInvalidRoutes(RouteError expected)
    {
        var result = expected switch
        {
            RouteError.TooShort => RoutePreparation.Prepare([Start, Start]),
            RouteError.OutOfArea => RoutePreparation.Prepare([Start, new GeoPoint(45, 22)]),
            RouteError.TooLarge => RoutePreparation.Prepare(Enumerable.Repeat(Start, 50_001).ToList()),
            RouteError.TooLong => RoutePreparation.Prepare([new GeoPoint(37.0, 22.0), new GeoPoint(37.5, 22.0)]),
            _ => RoutePreparation.Prepare("\u0001"),
        };

        result.Error.ShouldBe(expected);
        result.Route.ShouldBeNull();
    }

    [Fact]
    public void Analyze_FlatRoute()
    {
        var r = Analyze(5000, _ => 1000);

        r.DistanceKm.ShouldBe(5.0, 0.01);
        r.AscentM.ShouldBe(0);
        r.DescentM.ShouldBe(0);
        r.MinAltM.ShouldBe(1000);
        r.MaxAltM.ShouldBe(1000);
        r.Time.NaismithMin.ShouldBe(60);
        ((double)r.Time.ToblerMin).ShouldBe(60, 1);
        r.Time.CalibratedMin.ShouldBeNull();
        r.Time.RangeMinLow.ShouldBe(60);
        r.Time.RangeMinHigh.ShouldBe(60);
        r.Steepness.Single(s => s.Band == SteepnessBand.Lt10).SharePct.ShouldBe(100);
        r.Segments.Count.ShouldBe(1);
        r.Exposed.ShouldBeEmpty();
        r.GradeCode.ShouldBe("T1");
        r.RouteKey.Length.ShouldBe(64);
        r.RouteKey.ShouldBe(RouteAnalyzer.RouteKey(r.Polyline));
    }

    [Fact]
    public void Analyze_SteadyClimb_TimesGradeAndBands()
    {
        // 2 km at 20 % → +400 m.
        var r = Analyze(2000, d => 500 + (0.2 * d));

        ((double)r.AscentM).ShouldBe(400, 2);
        r.Time.NaismithMin.ShouldBe((int)Math.Round(TimeModels.NaismithMin(r.DistanceKm, r.AscentM)));
        ((double)r.Time.ToblerMin).ShouldBe(TimeModels.ToblerSegmentMin(2000, 400), 1);
        r.Steepness.Single(s => s.Band == SteepnessBand.From10To25).SharePct.ShouldBe(100);
        r.Steepness.Sum(s => s.SharePct).ShouldBe(100, 0.5);
        r.MaxGrade100.ShouldBe(20, 0.1);
        r.GradeCode.ShouldBe("T2");
        r.GradeReasons.ShouldContain("max_grade_100m");
        r.HighestKm.ShouldBe(r.DistanceKm, 0.01);
        r.CumulativeMin[^1].ShouldBe(r.Time.RangeMinHigh, 1e-6);
        r.MinutesAt(r.DistanceKm / 2).ShouldBe(r.Time.RangeMinHigh / 2.0, 1);
    }

    [Fact]
    public void Analyze_StaircaseDem_ToblerStaysNearTheSmoothTime()
    {
        // A coarse DEM turns a steady 20 % climb into 54 m steps every 270 m. Raw 25 m slopes there reach
        // ~216 % and Tobler would add hundreds of minutes per step; the 100 m window keeps it realistic.
        var smooth = Analyze(2000, d => 500 + (0.2 * d));
        var stairs = Analyze(2000, d => 500 + (0.2 * Math.Floor(d / 270) * 270));

        ((double)stairs.Time.ToblerMin).ShouldBeLessThan(smooth.Time.ToblerMin * 2.0);
        ((double)stairs.Time.ToblerMin).ShouldBeGreaterThan(smooth.Time.ToblerMin * 0.8);
        stairs.CumulativeMin[^1].ShouldBe(stairs.Time.RangeMinHigh, 1e-6);
    }

    [Fact]
    public void Analyze_SteepTop_ExposedHighAndSustainedCaution()
    {
        // 0–1000 m flat, 1000–1500 m at 35 %, 1500–1700 m at 50 %.
        static double Alt(double d) => d <= 1000 ? 1000 : d <= 1500 ? 1000 + ((d - 1000) * 0.35) : 1175 + ((d - 1500) * 0.5);
        var r = Analyze(1700, Alt);

        r.Exposed.ShouldContain(e => e.Kind == ExposureKind.Steep && e.Level == ExposureLevel.High && e.ToKm - e.FromKm >= 0.1);
        r.Exposed.ShouldContain(e => e.Kind == ExposureKind.SustainedSteep && e.Level == ExposureLevel.Caution);
        r.GradeCode.ShouldBe("T4");
        r.GradeReasons.ShouldContain("exposed_sections");
        r.Steepness.Sum(s => s.SharePct).ShouldBe(100, 0.5);
    }

    [Fact]
    public void Analyze_HighAltitudeRule()
    {
        var r = Analyze(1000, d => 2600 + (0.32 * d));
        r.GradeCode.ShouldBe("T4");
        r.GradeReasons.ShouldContain("high_altitude");
    }

    [Fact]
    public void Analyze_CalibratedModel_IncludedInRange()
    {
        var r = Analyze(3000, d => 800 + (0.1 * d), new CalibratedModel(2, 0));

        ((double)r.Time.CalibratedMin!.Value).ShouldBe(r.Time.NaismithMin * 2, 1);
        ((double)r.Time.RangeMinHigh).ShouldBe(TimeModels.RoundTo5(r.Time.CalibratedMin!.Value), 5);
    }

    [Fact]
    public void Analyze_RejectsElevationCountMismatch()
    {
        var (prepared, _) = RoutePreparation.Prepare(NorthLine(500));
        Should.Throw<ArgumentException>(() => RouteAnalyzer.Analyze(prepared!, [1, 2], Grading.DefaultRules));
    }

    [Fact]
    public void Profile_IsCappedAt500Points()
    {
        var r = Analyze(40_000, d => 1000 + (50 * Math.Sin(d / 500)));
        r.Profile.Count.ShouldBeLessThanOrEqualTo(500);
        r.Profile[0].Km.ShouldBe(0);
        r.Profile[^1].Km.ShouldBe(r.DistanceKm, 0.01);
    }

    [Fact]
    public void MovingMedian3_RemovesSpikes() =>
        RouteAnalyzer.MovingMedian3([100, 100, 500, 100, 100]).ShouldBe([100, 100, 100, 100, 100]);

    [Fact]
    public void Hysteresis_IgnoresNoiseBelow5M_ButCountsSustainedSmallSteps()
    {
        RouteAnalyzer.AscentDescent([100, 104, 100, 104, 100], 5).ShouldBe((0, 0));
        RouteAnalyzer.AscentDescent([100, 103, 106, 109, 112], 5).Ascent.ShouldBe(12, 0.001); // +6 at 106, +6 at 112
        RouteAnalyzer.AscentDescent([100, 110, 100], 5).ShouldBe((10, 10));
    }

    [Fact]
    public void DouglasPeucker_KeepsEndpoints()
    {
        var keep = RoutePreparation.DouglasPeucker([new GridPoint(0, 0), new GridPoint(1, 0.1), new GridPoint(2, 0)], 5);
        keep.ShouldBe([0, 2]);
    }
}
