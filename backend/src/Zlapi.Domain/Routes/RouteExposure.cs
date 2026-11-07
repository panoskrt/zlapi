namespace Zlapi.Domain.Routes;

public sealed record ExposedSection(
    double FromKm,
    double ToKm,
    string Reason,
    string Severity);

public static class RouteExposure
{
    private const double JoinToleranceKm = 1e-9;

    public static IReadOnlyList<ExposedSection> Find(IReadOnlyList<GradedSegment> gradedSegments)
    {
        ArgumentNullException.ThrowIfNull(gradedSegments);

        var highGrade = FindStretches(gradedSegments, grade => grade >= 40, 0.1)
            .Select(stretch => new ExposedSection(stretch.FromKm, stretch.ToKm, "steep", "high"));
        var sustainedSteep = FindStretches(gradedSegments, grade => grade >= 30 && grade < 40, 0.3)
            .Select(stretch => new ExposedSection(stretch.FromKm, stretch.ToKm, "sustained_steep", "caution"));

        return highGrade.Concat(sustainedSteep)
            .OrderBy(section => section.FromKm)
            .ThenBy(section => section.ToKm)
            .ToArray();
    }

    private static List<(double FromKm, double ToKm)> FindStretches(
        IReadOnlyList<GradedSegment> segments,
        Func<double, bool> qualifies,
        double minimumLengthKm)
    {
        var stretches = new List<(double FromKm, double ToKm)>();
        double? startKm = null;
        var endKm = 0d;

        void CompleteStretch()
        {
            if (startKm is { } start && endKm - start >= minimumLengthKm)
            {
                stretches.Add((start, endKm));
            }

            startKm = null;
        }

        foreach (var segment in segments)
        {
            if (!double.IsFinite(segment.FromKm) || !double.IsFinite(segment.ToKm) ||
                !double.IsFinite(segment.GradePct) || segment.FromKm < 0 || segment.ToKm <= segment.FromKm)
            {
                throw new ArgumentException("Each segment must have finite bounds and positive length.", nameof(segments));
            }

            if (!qualifies(Math.Abs(segment.GradePct)))
            {
                CompleteStretch();
                continue;
            }

            if (startKm is not null && Math.Abs(segment.FromKm - endKm) > JoinToleranceKm)
            {
                CompleteStretch();
            }

            startKm ??= segment.FromKm;
            endKm = segment.ToKm;
        }

        CompleteStretch();
        return stretches;
    }
}
