using Zlapi.Domain.Routes;

namespace Zlapi.Domain.Tests;

public sealed class RouteExposureTests
{
    [Fact]
    public void FindsHighAndSustainedExposureWithExactMinimumLengths()
    {
        var sections = RouteExposure.Find(
        [
            new GradedSegment(0, 0.05, 42),
            new GradedSegment(0.05, 0.1, -40),
            new GradedSegment(0.1, 0.2, 35),
            new GradedSegment(0.2, 0.4, -30)
        ]);

        Assert.Collection(
            sections,
            section =>
            {
                Assert.Equal("steep", section.Reason);
                Assert.Equal("high", section.Severity);
                Assert.Equal(0.1, section.ToKm);
            },
            section =>
            {
                Assert.Equal("sustained_steep", section.Reason);
                Assert.Equal("caution", section.Severity);
                Assert.Equal(0.4, section.ToKm);
            });
    }
}
