using Zlapi.Domain.Geo;

namespace Zlapi.Domain.Routes;

public enum RouteError
{
    None,
    Malformed,
    TooLarge,
    TooShort,
    OutOfArea,
    TooLong,
}

/// <summary>A route ready for DEM sampling: the simplified line and evenly spaced samples (§11.1 steps 2–3).</summary>
public sealed record PreparedRoute(
    int InputPoints,
    IReadOnlyList<GeoPoint> Simplified,
    double DistanceKm,
    IReadOnlyList<GeoPoint> Samples,
    IReadOnlyList<double> SampleDistanceM);

public static class RoutePreparation
{
    public const int MaxInputPoints = 50_000;
    public const double SimplifyToleranceM = 5;
    public const double SampleSpacingM = 25;
    public const int MaxSamples = 2_000;

    /// <summary>Decodes, validates, projects, simplifies (Douglas–Peucker 5 m) and resamples (25 m).</summary>
    public static (PreparedRoute? Route, RouteError Error) Prepare(string polyline)
    {
        if (!Polyline.TryDecode(polyline, out var points))
        {
            return (null, RouteError.Malformed);
        }

        return Prepare(points);
    }

    public static (PreparedRoute? Route, RouteError Error) Prepare(IReadOnlyList<GeoPoint> points)
    {
        ArgumentNullException.ThrowIfNull(points);
        if (points.Count > MaxInputPoints)
        {
            return (null, RouteError.TooLarge);
        }

        if (points.Any(p => !GreeceBounds.Contains(p)))
        {
            return (null, RouteError.OutOfArea);
        }

        // Drop consecutive duplicates; a route needs two distinct points.
        var distinct = new List<GeoPoint>(points.Count);
        foreach (var p in points)
        {
            if (distinct.Count == 0 || distinct[^1] != p)
            {
                distinct.Add(p);
            }
        }

        if (distinct.Count < 2)
        {
            return (null, RouteError.TooShort);
        }

        var grid = distinct.Select(Projections.ToGrid).ToArray();
        var keep = DouglasPeucker(grid, SimplifyToleranceM);
        var simplifiedGrid = keep.Select(i => grid[i]).ToArray();
        var simplified = keep.Select(i => distinct[i]).ToArray();

        var lengthM = 0.0;
        for (var i = 1; i < simplifiedGrid.Length; i++)
        {
            lengthM += simplifiedGrid[i - 1].DistanceTo(simplifiedGrid[i]);
        }

        if (lengthM < 1)
        {
            return (null, RouteError.TooShort);
        }

        var sampleCount = (int)Math.Ceiling(lengthM / SampleSpacingM) + 1;
        if (sampleCount > MaxSamples)
        {
            return (null, RouteError.TooLong);
        }

        var (samples, distances) = Resample(simplifiedGrid, lengthM, sampleCount);
        return (new PreparedRoute(points.Count, simplified, lengthM / 1000, samples, distances), RouteError.None);
    }

    /// <summary>Iterative Douglas–Peucker on projected metres. Returns kept indices in order.</summary>
    internal static List<int> DouglasPeucker(IReadOnlyList<GridPoint> pts, double tolerance)
    {
        var keep = new bool[pts.Count];
        keep[0] = keep[^1] = true;
        var stack = new Stack<(int From, int To)>();
        stack.Push((0, pts.Count - 1));
        while (stack.Count > 0)
        {
            var (from, to) = stack.Pop();
            double maxD = -1;
            var idx = -1;
            for (var i = from + 1; i < to; i++)
            {
                var d = SegmentDistance(pts[i], pts[from], pts[to]);
                if (d > maxD)
                {
                    maxD = d;
                    idx = i;
                }
            }

            if (idx >= 0 && maxD > tolerance)
            {
                keep[idx] = true;
                stack.Push((from, idx));
                stack.Push((idx, to));
            }
        }

        var result = new List<int>();
        for (var i = 0; i < keep.Length; i++)
        {
            if (keep[i])
            {
                result.Add(i);
            }
        }

        return result;
    }

    private static double SegmentDistance(GridPoint p, GridPoint a, GridPoint b)
    {
        var dx = b.X - a.X;
        var dy = b.Y - a.Y;
        var len2 = (dx * dx) + (dy * dy);
        if (len2 == 0)
        {
            return p.DistanceTo(a);
        }

        var t = Math.Clamp((((p.X - a.X) * dx) + ((p.Y - a.Y) * dy)) / len2, 0, 1);
        return p.DistanceTo(new GridPoint(a.X + (t * dx), a.Y + (t * dy)));
    }

    private static (List<GeoPoint> Samples, List<double> Distances) Resample(GridPoint[] line, double lengthM, int count)
    {
        var step = lengthM / (count - 1);
        var samples = new List<GeoPoint>(count);
        var distances = new List<double>(count);
        var seg = 0;
        var segStart = 0.0;
        var segLen = line[1].DistanceTo(line[0]);
        for (var k = 0; k < count; k++)
        {
            var target = k == count - 1 ? lengthM : k * step;
            while (seg < line.Length - 2 && segStart + segLen < target)
            {
                segStart += segLen;
                seg++;
                segLen = line[seg + 1].DistanceTo(line[seg]);
            }

            var t = segLen > 0 ? Math.Clamp((target - segStart) / segLen, 0, 1) : 0;
            var a = line[seg];
            var b = line[seg + 1];
            samples.Add(Projections.ToGeo(new GridPoint(a.X + ((b.X - a.X) * t), a.Y + ((b.Y - a.Y) * t))));
            distances.Add(target);
        }

        return (samples, distances);
    }
}
