using Zlapi.Domain.Routes;

namespace Zlapi.Domain.Tests;

public sealed class SteepnessTests
{
    [Theory]
    [InlineData(9.99, SteepnessBand.Lt10)]
    [InlineData(-10, SteepnessBand.From10To25)]
    [InlineData(24.99, SteepnessBand.From10To25)]
    [InlineData(25, SteepnessBand.From25To40)]
    [InlineData(40, SteepnessBand.From25To40)]
    [InlineData(-40.01, SteepnessBand.Gt40)]
    public void ClassifiesAbsoluteGradeAtBandBoundaries(double grade, SteepnessBand expected)
    {
        Assert.Equal(expected, Steepness.Classify(grade));
    }

    [Fact]
    public void SharesSumToOneHundredPercent()
    {
        var shares = Steepness.Shares(
        [
            new GradedSegment(0, 1, 5),
            new GradedSegment(1, 2, 20),
            new GradedSegment(2, 2.5, 40),
            new GradedSegment(2.5, 3, 45)
        ]);

        Assert.Equal(100, shares.Sum(share => share.SharePct), 10);
    }

    [Fact]
    public void MergesAdjacentSegmentsThatShareABand()
    {
        var merged = Steepness.MergeConsecutive(
        [
            new GradedSegment(0, 0.1, 4),
            new GradedSegment(0.1, 0.2, -8),
            new GradedSegment(0.2, 0.3, 12)
        ]);

        Assert.Equal(2, merged.Count);
        Assert.Equal(0.2, merged[0].ToKm);
    }
}
