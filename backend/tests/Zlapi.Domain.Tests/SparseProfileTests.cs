using Zlapi.Domain.Routes;

namespace Zlapi.Domain.Tests;

public sealed class SparseProfileTests
{
    [Fact]
    public void PickIndices_AllWhenFew() =>
        SparseProfile.PickIndices(4, 40).ShouldBe([0, 1, 2, 3]);

    [Fact]
    public void PickIndices_EvenlySpread_FirstAndLastIncluded()
    {
        SparseProfile.PickIndices(11, 3).ShouldBe([0, 5, 10]);
        SparseProfile.PickIndices(10, 4).ShouldBe([0, 3, 6, 9]);

        var many = SparseProfile.PickIndices(275, 40);
        many.Count.ShouldBe(40);
        many[0].ShouldBe(0);
        many[^1].ShouldBe(274);
        many.ShouldBe(many.Order().ToList());
    }

    [Fact]
    public void Interpolate_IsLinearBetweenKnownPoints()
    {
        var e = SparseProfile.Interpolate(5, [0, 2, 4], [1000, 1200, 1100]);

        e.ShouldBe([1000, 1100, 1200, 1150, 1100]);
    }

    [Fact]
    public void FromGrid_PutsEachCellRunAtItsMiddle_NoCliffs()
    {
        // Known every 2 samples: cells 1000 (samples 0–4), 1300 (6–10), 1400 (12).
        var e = SparseProfile.FromGrid(13, [0, 2, 4, 6, 8, 10, 12], [1000, 1000, 1000, 1300, 1300, 1300, 1400]);

        e[0].ShouldBe(1000);
        e[2].ShouldBe(1000); // middle of the first run
        e[5].ShouldBe(1150); // halfway between run middles 2 and 8
        e[8].ShouldBe(1300);
        e[12].ShouldBe(1400);
        e.Zip(e.Skip(1), (a, b) => Math.Abs(b - a)).Max().ShouldBe(50); // 300 m spread over 6 samples, not 1
    }

    [Fact]
    public void FromGrid_HoldsEndRunsFlat()
    {
        var e = SparseProfile.FromGrid(5, [0, 2, 4], [1000, 1200, 1200]);

        e.ShouldBe([1000, 1066.6666666666667, 1133.3333333333333, 1200, 1200]);
    }

    [Fact]
    public void Interpolate_RejectsUncoveredEnds() =>
        Should.Throw<ArgumentException>(() => SparseProfile.Interpolate(5, [0, 2], [1, 2]));
}
