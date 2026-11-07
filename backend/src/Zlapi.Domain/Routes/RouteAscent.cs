namespace Zlapi.Domain.Routes;

public sealed record ElevationTotals(double AscentM, double DescentM);

public static class RouteAscent
{
    public static ElevationTotals Calculate(IReadOnlyList<double> elevationsM, double hysteresisM = 5)
    {
        ArgumentNullException.ThrowIfNull(elevationsM);
        if (!double.IsFinite(hysteresisM) || hysteresisM <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(hysteresisM), "Hysteresis must be finite and positive.");
        }

        if (elevationsM.Count == 0 || elevationsM.Any(value => !double.IsFinite(value)))
        {
            throw new ArgumentException("At least one finite elevation is required.", nameof(elevationsM));
        }

        var ascent = 0d;
        var descent = 0d;
        var anchor = elevationsM[0];
        var extreme = anchor;
        var direction = 0;

        foreach (var elevation in elevationsM.Skip(1))
        {
            if (direction == 0)
            {
                if (elevation - anchor >= hysteresisM)
                {
                    direction = 1;
                    extreme = elevation;
                    ascent += elevation - anchor;
                }
                else if (anchor - elevation >= hysteresisM)
                {
                    direction = -1;
                    extreme = elevation;
                    descent += anchor - elevation;
                }

                continue;
            }

            if (direction > 0)
            {
                if (elevation > extreme)
                {
                    ascent += elevation - extreme;
                    extreme = elevation;
                }
                else if (extreme - elevation >= hysteresisM)
                {
                    descent += extreme - elevation;
                    direction = -1;
                    extreme = elevation;
                }
            }
            else if (elevation < extreme)
            {
                descent += extreme - elevation;
                extreme = elevation;
            }
            else if (elevation - extreme >= hysteresisM)
            {
                ascent += elevation - extreme;
                direction = 1;
                extreme = elevation;
            }
        }

        return new ElevationTotals(ascent, descent);
    }
}
