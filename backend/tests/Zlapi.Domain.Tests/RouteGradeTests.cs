using Zlapi.Domain.Routes;

namespace Zlapi.Domain.Tests;

public sealed class RouteGradeTests
{
    private static readonly GradeRule[] Rules =
    [
        new("T5", MinimumGrade100Pct: 60),
        new("T4", MinimumGrade100Pct: 45, MinimumAltitudeM: 2500, MinimumGradeAtAltitudePct: 30),
        new("T3", MinimumGrade100Pct: 30),
        new("T2", MinimumGrade100Pct: 15),
        new("T1")
    ];

    [Theory]
    [InlineData(60, 1000, "T5")]
    [InlineData(50, 1000, "T4")]
    [InlineData(30, 2500, "T4")]
    [InlineData(30, 2499, "T3")]
    [InlineData(15, 1000, "T2")]
    [InlineData(14.99, 1000, "T1")]
    public void FirstMatchingRuleIsTheGrade(double maximumGrade, double maximumAltitude, string expected)
    {
        var grade = RouteGradeClassifier.Classify(maximumGrade, maximumAltitude, false, Rules);

        Assert.Equal(expected, grade.Code);
    }

    [Fact]
    public void T6IsNeverAssignedAutomatically()
    {
        var rules = new[] { new GradeRule("T6"), new GradeRule("T1") };

        Assert.Equal("T1", RouteGradeClassifier.Classify(0, 0, false, rules).Code);
    }
}
