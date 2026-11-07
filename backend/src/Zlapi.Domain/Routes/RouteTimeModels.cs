namespace Zlapi.Domain.Routes;

public sealed record RouteSample(double DistanceM, double AltitudeM);

public sealed record RouteTimeEstimate(
    double NaismithMinutes,
    double ToblerMinutes,
    double? CalibratedMinutes,
    double RangeMinMinutes,
    double RangeMaxMinutes);

public static class RouteTimeModels
{
    public static double NaismithMinutes(double distanceKm, double ascentM)
    {
        ValidateNonNegativeFinite(distanceKm, nameof(distanceKm));
        ValidateNonNegativeFinite(ascentM, nameof(ascentM));

        return 60 * (distanceKm / 5 + ascentM / 600);
    }

    public static double ToblerSpeedKmh(double grade)
    {
        if (!double.IsFinite(grade))
        {
            throw new ArgumentOutOfRangeException(nameof(grade), "Grade must be finite.");
        }

        return 6 * Math.Exp(-3.5 * Math.Abs(grade + 0.05));
    }

    public static double ToblerMinutes(IReadOnlyList<RouteSample> samples)
    {
        ArgumentNullException.ThrowIfNull(samples);
        if (samples.Count < 2)
        {
            throw new ArgumentException("At least two route samples are required.", nameof(samples));
        }

        var minutes = 0d;
        var previous = samples[0];
        ValidateSample(previous, 0);

        for (var index = 1; index < samples.Count; index++)
        {
            var current = samples[index];
            ValidateSample(current, index);
            var distanceM = current.DistanceM - previous.DistanceM;
            if (distanceM <= 0)
            {
                throw new ArgumentException("Route sample distances must be strictly increasing.", nameof(samples));
            }

            var grade = (current.AltitudeM - previous.AltitudeM) / distanceM;
            var speedKmh = ToblerSpeedKmh(grade);
            minutes += 60 * (distanceM / 1000) / speedKmh;
            previous = current;
        }

        return minutes;
    }

    public static RouteTimeEstimate Estimate(
        double distanceKm,
        double ascentM,
        IReadOnlyList<RouteSample> samples,
        bool calibratedEnabled = false,
        double? calibratedNaismithCoefficient = null,
        double? calibratedToblerCoefficient = null)
    {
        var naismith = NaismithMinutes(distanceKm, ascentM);
        var tobler = ToblerMinutes(samples);
        double? calibrated = null;

        if (calibratedEnabled)
        {
            if (calibratedNaismithCoefficient is not { } a || !double.IsFinite(a) ||
                calibratedToblerCoefficient is not { } b || !double.IsFinite(b))
            {
                throw new ArgumentException("Finite calibration coefficients are required when the model is enabled.");
            }

            calibrated = a * naismith + b * tobler;
            if (!double.IsFinite(calibrated.Value) || calibrated.Value < 0)
            {
                throw new ArgumentException("Calibration coefficients must produce a finite non-negative time.");
            }
        }

        var estimates = calibrated is { } calibratedMinutes
            ? new[] { naismith, tobler, calibratedMinutes }
            : [naismith, tobler];

        return new RouteTimeEstimate(
            naismith,
            tobler,
            calibrated,
            RoundToFiveMinutes(estimates.Min()),
            RoundToFiveMinutes(estimates.Max()));
    }

    public static double RoundToFiveMinutes(double minutes)
    {
        ValidateNonNegativeFinite(minutes, nameof(minutes));
        return Math.Round(minutes / 5, MidpointRounding.AwayFromZero) * 5;
    }

    private static void ValidateSample(RouteSample sample, int index)
    {
        if (!double.IsFinite(sample.DistanceM) || !double.IsFinite(sample.AltitudeM))
        {
            throw new ArgumentException($"Route sample {index} must contain finite values.");
        }
    }

    private static void ValidateNonNegativeFinite(double value, string parameterName)
    {
        if (!double.IsFinite(value) || value < 0)
        {
            throw new ArgumentOutOfRangeException(parameterName, "Value must be finite and non-negative.");
        }
    }
}
