namespace Zlapi.Domain.Routes;

/// <summary>Steepness band on |grade| with half-open intervals (§11.3).</summary>
public enum SteepnessBand
{
    Lt10,
    From10To25,
    From25To40,
    Gt40,
}

public enum ExposureKind
{
    Steep,
    SustainedSteep,
}

public enum ExposureLevel
{
    Caution,
    High,
}

/// <summary>One row of <c>grades.json</c>. The first matching row wins.</summary>
public sealed record GradeRule(string Code, double MinMaxGrade100, int? MinMaxAltM);

public static class Grading
{
    public static SteepnessBand BandFor(double gradePct)
    {
        var g = Math.Abs(gradePct);
        return g switch
        {
            < 10 => SteepnessBand.Lt10,
            < 25 => SteepnessBand.From10To25,
            < 40 => SteepnessBand.From25To40,
            _ => SteepnessBand.Gt40,
        };
    }

    /// <summary>Applies the rules in order; T6 is never assigned automatically.</summary>
    public static string GradeFor(double maxGrade100, double maxAltM, IReadOnlyList<GradeRule> rules)
    {
        ArgumentNullException.ThrowIfNull(rules);
        foreach (var r in rules)
        {
            if (maxGrade100 >= r.MinMaxGrade100 && (r.MinMaxAltM is null || maxAltM >= r.MinMaxAltM))
            {
                return r.Code == "T6" ? "T5" : r.Code;
            }
        }

        return "T1";
    }

    /// <summary>The provisional grade table from §11.3 (mirrors data/grades.json).</summary>
    public static IReadOnlyList<GradeRule> DefaultRules { get; } =
    [
        new("T5", 60, null),
        new("T4", 45, null),
        new("T4", 30, 2500),
        new("T3", 30, null),
        new("T2", 15, null),
        new("T1", 0, null),
    ];
}
