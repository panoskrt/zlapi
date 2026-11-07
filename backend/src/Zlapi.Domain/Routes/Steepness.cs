namespace Zlapi.Domain.Routes;

public enum SteepnessBand
{
    Lt10,
    From10To25,
    From25To40,
    Gt40
}

public sealed record GradedSegment(double FromKm, double ToKm, double GradePct);

public sealed record SteepnessShare(SteepnessBand Band, double SharePct);

public static class Steepness
{
    private const double JoinToleranceKm = 1e-9;

    public static SteepnessBand Classify(double gradePct)
    {
        if (!double.IsFinite(gradePct))
        {
            throw new ArgumentOutOfRangeException(nameof(gradePct), "Grade must be finite.");
        }

        var absoluteGrade = Math.Abs(gradePct);
        if (absoluteGrade < 10)
        {
            return SteepnessBand.Lt10;
        }

        if (absoluteGrade < 25)
        {
            return SteepnessBand.From10To25;
        }

        return absoluteGrade <= 40 ? SteepnessBand.From25To40 : SteepnessBand.Gt40;
    }

    public static IReadOnlyList<SteepnessShare> Shares(IReadOnlyList<GradedSegment> segments)
    {
        ArgumentNullException.ThrowIfNull(segments);
        var lengths = Enum.GetValues<SteepnessBand>().ToDictionary(band => band, _ => 0d);
        var totalKm = 0d;
        double? previousEndKm = null;

        foreach (var segment in segments)
        {
            var lengthKm = segment.ToKm - segment.FromKm;
            if (!double.IsFinite(segment.FromKm) || !double.IsFinite(segment.ToKm) ||
                !double.IsFinite(segment.GradePct) || segment.FromKm < 0 || lengthKm <= 0)
            {
                throw new ArgumentException("Each segment must have finite bounds and positive length.", nameof(segments));
            }

            if (previousEndKm is { } previousEnd && segment.FromKm < previousEnd - JoinToleranceKm)
            {
                throw new ArgumentException("Segments must not overlap or move backwards.", nameof(segments));
            }

            lengths[Classify(segment.GradePct)] += lengthKm;
            totalKm += lengthKm;
            previousEndKm = segment.ToKm;
        }

        if (totalKm == 0)
        {
            return Enum.GetValues<SteepnessBand>()
                .Select(band => new SteepnessShare(band, 0))
                .ToArray();
        }

        return Enum.GetValues<SteepnessBand>()
            .Select(band => new SteepnessShare(band, lengths[band] / totalKm * 100))
            .ToArray();
    }

    public static IReadOnlyList<GradedSegment> MergeConsecutive(IReadOnlyList<GradedSegment> segments)
    {
        ArgumentNullException.ThrowIfNull(segments);
        var merged = new List<GradedSegment>();
        SteepnessBand? currentBand = null;

        foreach (var segment in segments)
        {
            var band = Classify(segment.GradePct);
            if (currentBand == band &&
                merged.Count > 0 &&
                Math.Abs(merged[^1].ToKm - segment.FromKm) <= JoinToleranceKm)
            {
                merged[^1] = merged[^1] with { ToKm = segment.ToKm };
            }
            else
            {
                merged.Add(segment);
                currentBand = band;
            }
        }

        return merged;
    }
}
