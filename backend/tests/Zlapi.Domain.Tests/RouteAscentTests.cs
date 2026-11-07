using Zlapi.Domain.Routes;

namespace Zlapi.Domain.Tests;

public sealed class RouteAscentTests
{
    [Fact]
    public void IgnoresNoiseBelowHysteresisAndCountsConfirmedClimbAndDescent()
    {
        var totals = RouteAscent.Calculate([100, 102, 105, 107, 104, 100]);

        Assert.Equal(7, totals.AscentM);
        Assert.Equal(7, totals.DescentM);
    }
}
