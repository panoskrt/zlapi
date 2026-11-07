using Zlapi.Domain.Routes;

namespace Zlapi.Domain.Tests;

public sealed class RouteTimeModelsTests
{
    [Fact]
    public void NaismithMatchesTheGoldenValue()
    {
        Assert.Equal(180, RouteTimeModels.NaismithMinutes(10, 600));
    }

    [Theory]
    [InlineData(0, 5.036, 0.01)]
    [InlineData(-0.05, 6, 0.001)]
    public void ToblerSpeedMatchesGoldenValues(double grade, double expected, double tolerance)
    {
        Assert.InRange(RouteTimeModels.ToblerSpeedKmh(grade), expected - tolerance, expected + tolerance);
    }

    [Fact]
    public void ToblerTimeForFlatFiveKilometresMatchesSpeedFormula()
    {
        var samples = new[] { new RouteSample(0, 0), new RouteSample(5000, 0) };
        var expectedMinutes = 60 * 5 / RouteTimeModels.ToblerSpeedKmh(0);

        Assert.Equal(expectedMinutes, RouteTimeModels.ToblerMinutes(samples), 10);
    }

    [Fact]
    public void CalibratedModelIsDisabledByDefaultAndRangeIsRounded()
    {
        var result = RouteTimeModels.Estimate(
            10,
            600,
            [new RouteSample(0, 0), new RouteSample(10000, 0)]);

        Assert.Null(result.CalibratedMinutes);
        Assert.Equal(180, result.NaismithMinutes);
        Assert.Equal(120, result.RangeMinMinutes);
        Assert.Equal(180, result.RangeMaxMinutes);
        Assert.Equal(0, result.RangeMinMinutes % 5);
    }
}
