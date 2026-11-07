namespace Zlapi.Domain.Routes;

public sealed record GradeRule(
    string Code,
    double? MinimumGrade100Pct = null,
    double? MinimumAltitudeM = null,
    double? MinimumGradeAtAltitudePct = null);

public sealed record RouteGrade(string Code, IReadOnlyList<string> Reasons);

public static class RouteGradeClassifier
{
    public static RouteGrade Classify(
        double maximumGrade100Pct,
        double maximumAltitudeM,
        bool hasExposedSections,
        IReadOnlyList<GradeRule> orderedRules)
    {
        ArgumentNullException.ThrowIfNull(orderedRules);
        if (!double.IsFinite(maximumGrade100Pct) || maximumGrade100Pct < 0 ||
            !double.IsFinite(maximumAltitudeM))
        {
            throw new ArgumentOutOfRangeException(nameof(maximumGrade100Pct), "Grade and altitude must be finite.");
        }

        var match = orderedRules.FirstOrDefault(rule =>
            rule.Code != "T6" &&
            (rule.MinimumGrade100Pct is { } minimumGrade && maximumGrade100Pct >= minimumGrade ||
             rule.MinimumAltitudeM is { } minimumAltitude &&
             rule.MinimumGradeAtAltitudePct is { } altitudeGrade &&
             maximumAltitudeM >= minimumAltitude &&
             maximumGrade100Pct >= altitudeGrade ||
             rule.MinimumGrade100Pct is null &&
             rule.MinimumAltitudeM is null &&
             rule.MinimumGradeAtAltitudePct is null));

        if (match is null)
        {
            throw new ArgumentException("The ordered grade rules do not provide a matching default.", nameof(orderedRules));
        }

        var reasons = new List<string>();
        if (maximumGrade100Pct > 0)
        {
            reasons.Add("max_grade_100m");
        }

        if (maximumAltitudeM >= 2_500 && maximumGrade100Pct >= 30)
        {
            reasons.Add("high_altitude");
        }

        if (hasExposedSections)
        {
            reasons.Add("exposed_sections");
        }

        return new RouteGrade(match.Code, reasons);
    }
}
