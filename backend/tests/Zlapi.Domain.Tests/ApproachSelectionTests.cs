using Zlapi.Domain.Geo;
using Zlapi.Domain.Routes;

namespace Zlapi.Domain.Tests;

public sealed class ApproachSelectionTests
{
    private static readonly GeoPoint Summit = new(40.0, 22.0);

    // About 1 km of latitude is 0.008993°; 1 km of longitude at 40° N is 0.011740°.
    private static ApproachCandidate At(string id, double northKm, double eastKm, ApproachSource source = ApproachSource.Trailhead) =>
        new(id, new GeoPoint(Summit.Lat + (northKm * 0.008993), Summit.Lon + (eastKm * 0.011740)), source);

    [Theory]
    [InlineData(10, 350, 20)]
    [InlineData(0, 180, 180)]
    [InlineData(90, 270, 180)]
    [InlineData(45, 45, 0)]
    [InlineData(359, 1, 2)]
    public void AngleBetween_IsTheSmallerArc(double a, double b, double expected) =>
        ApproachSelection.AngleBetween(a, b).ShouldBe(expected, 1e-9);

    [Fact]
    public void Select_PicksNearestPerSide_AndSkipsSameSide()
    {
        var picked = ApproachSelection.Select(Summit, [
            At("north-near", 2, 0),
            At("north-far", 4, 0.5), // same side as north-near: skipped
            At("east", 0, 3),
            At("south", -5, 0),
            At("west", 0, -6), // a 4th side, over the limit of 3
        ]);

        picked.Select(p => p.Start.Id).ShouldBe(["north-near", "east", "south"]);
        picked[0].StraightKm.ShouldBe(2, 0.01);
        picked[0].BearingDeg.ShouldBe(0, 0.5);
        picked[1].BearingDeg.ShouldBe(90, 0.5);
        picked[2].BearingDeg.ShouldBe(180, 0.5);
    }

    [Fact]
    public void Select_DropsTooCloseAndTooFar()
    {
        var picked = ApproachSelection.Select(Summit, [
            At("on-top", 0.1, 0),
            At("too-far", -12, 0),
            At("ok", 0, 5),
        ]);

        picked.Select(p => p.Start.Id).ShouldBe(["ok"]);
    }

    [Fact]
    public void Select_PrefersATrailheadOverASlightlyCloserVillage()
    {
        // Village at 2 km ranks as 3 km; the trailhead at 2.5 km on the same side wins.
        var picked = ApproachSelection.Select(Summit, [
            At("village", 2, 0, ApproachSource.Settlement),
            At("trailhead", 2.5, 0.2),
        ]);

        picked.Select(p => p.Start.Id).ShouldBe(["trailhead"]);
    }

    [Fact]
    public void Select_TiesBreakById_AndRespectsMax()
    {
        var picked = ApproachSelection.Select(Summit, [At("b", 0, 3), At("a", 0, -3)], max: 1);

        picked.Select(p => p.Start.Id).ShouldBe(["a"]);
        ApproachSelection.Select(Summit, []).ShouldBeEmpty();
    }
}
