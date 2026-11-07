using Zlapi.Domain.Geo;

namespace Zlapi.Domain.Tests;

public sealed class GeoMathTests
{
    [Fact]
    public void HaversineDistanceMatchesOneDegreeAtTheEquator()
    {
        var distance = GeoMath.HaversineDistanceKm(new GeoPoint(0, 0), new GeoPoint(0, 1));

        Assert.Equal(111.195, distance, 2);
    }

    [Fact]
    public void InitialBearingIsClockwiseFromNorth()
    {
        var bearing = GeoMath.InitialBearingDegrees(new GeoPoint(0, 0), new GeoPoint(0, 1));

        Assert.Equal(90, bearing, 5);
    }

    [Fact]
    public void DmsFormatRoundsSecondsWithCarry()
    {
        var point = new GeoPoint(59.6 / 3600, -22 - 21d / 60 - 45.5 / 3600);

        Assert.Equal("00°01′00″N 22°21′46″W", GeoMath.FormatDms(point));
    }
}
