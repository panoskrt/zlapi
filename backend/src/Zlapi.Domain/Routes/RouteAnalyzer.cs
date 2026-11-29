using System.Security.Cryptography;
using System.Text;
using Zlapi.Domain.Geo;

namespace Zlapi.Domain.Routes;

public sealed record ProfileSample(double Km, double AltM, double GradePct);

public sealed record BandShare(SteepnessBand Band, double SharePct);

public sealed record BandRun(double FromKm, double ToKm, SteepnessBand Band);

public sealed record Exposure(double FromKm, double ToKm, ExposureKind Kind, ExposureLevel Level);

public sealed record RouteTimes(int NaismithMin, int ToblerMin, int? CalibratedMin, int RangeMinLow, int RangeMinHigh);

/// <summary>Optional calibrated time model (§11.2); null when <c>Features:CalibratedTimeModel</c> is off.</summary>
public sealed record CalibratedModel(double A, double B);

public sealed record RouteResult(
    string RouteKey,
    string Polyline,
    int InputPoints,
    int SimplifiedPoints,
    double DistanceKm,
    int AscentM,
    int DescentM,
    int MinAltM,
    int MaxAltM,
    IReadOnlyList<ProfileSample> Profile,
    RouteTimes Time,
    IReadOnlyList<BandShare> Steepness,
    IReadOnlyList<BandRun> Segments,
    IReadOnlyList<Exposure> Exposed,
    string GradeCode,
    IReadOnlyList<string> GradeReasons,
    double MaxGrade100,
    IReadOnlyList<GeoPoint> Samples,
    IReadOnlyList<double> SampleKm,
    IReadOnlyList<double> SmoothedAltM,
    IReadOnlyList<double> CumulativeMin,
    int HighestIndex)
{
    public GeoPoint HighestPoint => Samples[HighestIndex];

    public double HighestKm => SampleKm[HighestIndex];

    /// <summary>Scaled cumulative minutes at a distance along the route (§11.1 step 8).</summary>
    public double MinutesAt(double km)
    {
        if (km <= 0)
        {
            return 0;
        }

        if (km >= SampleKm[^1])
        {
            return CumulativeMin[^1];
        }

        var i = 1;
        while (SampleKm[i] < km)
        {
            i++;
        }

        var t = (km - SampleKm[i - 1]) / (SampleKm[i] - SampleKm[i - 1]);
        return CumulativeMin[i - 1] + (t * (CumulativeMin[i] - CumulativeMin[i - 1]));
    }
}

/// <summary>Route metrics from a prepared route plus DEM elevations (§11.1 steps 4–8, §11.2, §11.3).</summary>
public static class RouteAnalyzer
{
    public const double HysteresisM = 5;
    public const double GradeWindowM = 100;
    public const int MaxProfilePoints = 500;

    public static RouteResult Analyze(
        PreparedRoute route,
        IReadOnlyList<double> demAltM,
        IReadOnlyList<GradeRule> gradeRules,
        CalibratedModel? calibrated = null)
    {
        ArgumentNullException.ThrowIfNull(route);
        ArgumentNullException.ThrowIfNull(demAltM);
        if (demAltM.Count != route.Samples.Count)
        {
            throw new ArgumentException("One elevation per sample is required.", nameof(demAltM));
        }

        var d = route.SampleDistanceM.ToArray();
        var h = MovingMedian3(demAltM);
        var n = h.Length;
        var lengthM = d[^1];

        var (ascent, descent) = AscentDescent(h, HysteresisM);

        // Grades: centred 100 m window at each sample, and per 25 m segment at its midpoint.
        var sampleGrade = new double[n];
        for (var i = 0; i < n; i++)
        {
            sampleGrade[i] = GradeAt(d, h, d[i]);
        }

        var segGrade = new double[n - 1];
        var segLen = new double[n - 1];
        for (var i = 0; i < n - 1; i++)
        {
            segLen[i] = d[i + 1] - d[i];
            segGrade[i] = GradeAt(d, h, (d[i] + d[i + 1]) / 2);
        }

        // Times. Tobler's slope for each 25 m segment is the centred 100 m window grade at its midpoint, not the
        // raw Δh of the segment: with a ~90 m DEM a single 25 m step can rise 50–70 m (200–280 %), where
        // Tobler's speed tends to zero and one segment alone adds hours (deviation from §11.2, approved).
        var tobler = new double[n];
        for (var i = 1; i < n; i++)
        {
            tobler[i] = tobler[i - 1] + TimeModels.ToblerSegmentMin(segLen[i - 1], segGrade[i - 1] / 100 * segLen[i - 1]);
        }

        var naismith = TimeModels.NaismithMin(route.DistanceKm, ascent);
        double? calibratedMin = calibrated is null ? null : TimeModels.CalibratedMin(naismith, tobler[^1], calibrated.A, calibrated.B);
        var models = new List<double> { naismith, tobler[^1] };
        if (calibratedMin is { } c)
        {
            models.Add(c);
        }

        var low = TimeModels.RoundTo5(models.Min());
        var high = TimeModels.RoundTo5(models.Max());
        // Schedule times use Tobler's shape scaled to the slower model's displayed total (rangeMin[1]).
        var scale = tobler[^1] > 0 ? high / tobler[^1] : 0;
        var cumulative = tobler.Select(t => t * scale).ToArray();

        // Steepness shares and band runs.
        var bandLen = new double[4];
        var runs = new List<BandRun>();
        for (var i = 0; i < n - 1; i++)
        {
            var band = Grading.BandFor(segGrade[i]);
            bandLen[(int)band] += segLen[i];
            if (runs.Count > 0 && runs[^1].Band == band)
            {
                runs[^1] = runs[^1] with { ToKm = d[i + 1] / 1000 };
            }
            else
            {
                runs.Add(new BandRun(d[i] / 1000, d[i + 1] / 1000, band));
            }
        }

        var shares = Enum.GetValues<SteepnessBand>()
            .Select(b => new BandShare(b, Math.Round(100 * bandLen[(int)b] / lengthM, 1)))
            .ToList();
        runs = runs.Select(r => r with { FromKm = Math.Round(r.FromKm, 2), ToKm = Math.Round(r.ToKm, 2) }).ToList();

        var exposed = Exposures(d, segGrade);
        var maxGrade100 = MaxGrade100(d, h);
        var maxAlt = h.Max();
        var grade = Grading.GradeFor(maxGrade100, maxAlt, gradeRules);
        var reasons = new List<string>();
        if (maxGrade100 >= 15)
        {
            reasons.Add("max_grade_100m");
        }

        if (maxAlt >= 2500)
        {
            reasons.Add("high_altitude");
        }

        if (exposed.Count > 0)
        {
            reasons.Add("exposed_sections");
        }

        var encoded = Polyline.Encode(route.Simplified);
        var highest = Array.IndexOf(h, maxAlt);

        return new RouteResult(
            RouteKey(encoded),
            encoded,
            route.InputPoints,
            route.Simplified.Count,
            Math.Round(route.DistanceKm, 2),
            (int)Math.Round(ascent),
            (int)Math.Round(descent),
            (int)Math.Round(h.Min()),
            (int)Math.Round(maxAlt),
            Profile(d, h, sampleGrade),
            new RouteTimes((int)Math.Round(naismith), (int)Math.Round(tobler[^1]), calibratedMin is { } cm ? (int)Math.Round(cm) : null, low, high),
            shares,
            runs,
            exposed,
            grade,
            reasons,
            Math.Round(maxGrade100, 1),
            route.Samples,
            d.Select(x => x / 1000).ToArray(),
            h,
            cumulative,
            highest);
    }

    public static string RouteKey(string encodedSimplified) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(encodedSimplified)));

    internal static double[] MovingMedian3(IReadOnlyList<double> v)
    {
        var r = new double[v.Count];
        for (var i = 0; i < v.Count; i++)
        {
            if (i == 0 || i == v.Count - 1)
            {
                r[i] = v[i];
                continue;
            }

            double a = v[i - 1], b = v[i], c = v[i + 1];
            r[i] = Math.Max(Math.Min(a, b), Math.Min(Math.Max(a, b), c));
        }

        return r;
    }

    /// <summary>Cumulative climb and descent, counting a change only once it exceeds the hysteresis.</summary>
    internal static (double Ascent, double Descent) AscentDescent(IReadOnlyList<double> h, double hysteresis)
    {
        double ascent = 0, descent = 0, reference = h[0];
        for (var i = 1; i < h.Count; i++)
        {
            var diff = h[i] - reference;
            if (diff >= hysteresis)
            {
                ascent += diff;
                reference = h[i];
            }
            else if (-diff >= hysteresis)
            {
                descent -= diff;
                reference = h[i];
            }
        }

        return (ascent, descent);
    }

    private static double AltAt(double[] d, double[] h, double x)
    {
        if (x <= d[0])
        {
            return h[0];
        }

        if (x >= d[^1])
        {
            return h[^1];
        }

        var i = Array.BinarySearch(d, x);
        if (i >= 0)
        {
            return h[i];
        }

        i = ~i;
        var t = (x - d[i - 1]) / (d[i] - d[i - 1]);
        return h[i - 1] + (t * (h[i] - h[i - 1]));
    }

    /// <summary>100·Δh/Δx over a centred 100 m window, shrunk at the route ends.</summary>
    private static double GradeAt(double[] d, double[] h, double x)
    {
        var a = Math.Max(d[0], x - (GradeWindowM / 2));
        var b = Math.Min(d[^1], x + (GradeWindowM / 2));
        return b - a <= 0 ? 0 : 100 * (AltAt(d, h, b) - AltAt(d, h, a)) / (b - a);
    }

    /// <summary>Max |grade| over any 100 m window (the whole route if shorter).</summary>
    internal static double MaxGrade100(double[] d, double[] h)
    {
        var length = d[^1];
        if (length <= GradeWindowM)
        {
            return length > 0 ? Math.Abs(100 * (h[^1] - h[0]) / length) : 0;
        }

        var max = 0.0;
        for (var i = 0; i < d.Length && d[i] + GradeWindowM <= length; i++)
        {
            max = Math.Max(max, Math.Abs(100 * (AltAt(d, h, d[i] + GradeWindowM) - h[i]) / GradeWindowM));
        }

        return max;
    }

    /// <summary>
    /// Terrain-only exposure (provisional): ≥100 m at |grade| ≥ 40 % → high; ≥300 m at ≥ 30 % → caution,
    /// counting only the part of the run that is not already high.
    /// </summary>
    internal static List<Exposure> Exposures(double[] d, double[] segGrade)
    {
        var high = Runs(d, segGrade, 40).Where(r => r.To - r.From >= 100).ToList();
        var result = high.Select(r => new Exposure(Math.Round(r.From / 1000, 2), Math.Round(r.To / 1000, 2), ExposureKind.Steep, ExposureLevel.High)).ToList();
        foreach (var r in Runs(d, segGrade, 30))
        {
            var overlap = high.Sum(hr => Math.Max(0, Math.Min(r.To, hr.To) - Math.Max(r.From, hr.From)));
            if (r.To - r.From - overlap >= 300)
            {
                result.Add(new Exposure(Math.Round(r.From / 1000, 2), Math.Round(r.To / 1000, 2), ExposureKind.SustainedSteep, ExposureLevel.Caution));
            }
        }

        return result.OrderBy(e => e.FromKm).ToList();
    }

    private static List<(double From, double To)> Runs(double[] d, double[] segGrade, double threshold)
    {
        var runs = new List<(double From, double To)>();
        for (var i = 0; i < segGrade.Length; i++)
        {
            if (Math.Abs(segGrade[i]) < threshold)
            {
                continue;
            }

            if (runs.Count > 0 && Math.Abs(runs[^1].To - d[i]) < 1e-9)
            {
                runs[^1] = (runs[^1].From, d[i + 1]);
            }
            else
            {
                runs.Add((d[i], d[i + 1]));
            }
        }

        return runs;
    }

    private static List<ProfileSample> Profile(double[] d, double[] h, double[] grade)
    {
        var n = d.Length;
        var step = Math.Max(1, (int)Math.Ceiling(n / (double)MaxProfilePoints));
        var result = new List<ProfileSample>();
        for (var i = 0; i < n; i += step)
        {
            result.Add(new ProfileSample(Math.Round(d[i] / 1000, 3), Math.Round(h[i]), Math.Round(grade[i], 1)));
        }

        if ((n - 1) % step != 0)
        {
            if (result.Count == MaxProfilePoints)
            {
                result.RemoveAt(result.Count - 1);
            }

            result.Add(new ProfileSample(Math.Round(d[^1] / 1000, 3), Math.Round(h[^1]), Math.Round(grade[^1], 1)));
        }

        return result;
    }
}
