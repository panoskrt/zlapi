using Zlapi.Domain.Weather;

namespace Zlapi.Domain.Tests;

public sealed class ClimatologyRulesTests
{
    [Fact]
    public void Windows_SameDateEveryYear_PlusMinusSevenDays()
    {
        var w = ClimatologyRules.Windows(new DateOnly(2027, 7, 15));
        w.Count.ShouldBe(20);
        w[0].ShouldBe((new DateOnly(2005, 7, 8), new DateOnly(2005, 7, 22)));
        w[^1].ShouldBe((new DateOnly(2024, 7, 8), new DateOnly(2024, 7, 22)));
    }

    [Fact]
    public void Windows_CrossTheYearBoundary()
    {
        var w = ClimatologyRules.Windows(new DateOnly(2027, 1, 3));
        w[0].ShouldBe((new DateOnly(2004, 12, 27), new DateOnly(2005, 1, 10)));
    }

    [Fact]
    public void Windows_29February_UsesThe28thInCommonYears()
    {
        var w = ClimatologyRules.Windows(new DateOnly(2028, 2, 29));
        w[0].ShouldBe((new DateOnly(2005, 2, 21), new DateOnly(2005, 3, 7)));
        w[3].ShouldBe((new DateOnly(2008, 2, 22), new DateOnly(2008, 3, 7)));
    }

    /// <summary>Golden values: Hyndman–Fan type 7 on 1..10 gives 1.9, 5.5, 9.1.</summary>
    [Fact]
    public void Percentiles_Type7_Golden()
    {
        ClimatologyRules.Percentiles([10, 3, 1, 7, 5, 2, 9, 4, 8, 6]).ShouldBe([1.9, 5.5, 9.1]);
    }

    [Fact]
    public void Percentiles_RoundsToTenths_AndIgnoresNonFinite()
    {
        ClimatologyRules.Percentiles([-5.94, double.NaN, -5.94]).ShouldBe([-5.9, -5.9, -5.9]);
    }

    [Fact]
    public void Percentiles_Empty_IsNull() => ClimatologyRules.Percentiles([]).ShouldBeNull();
}
