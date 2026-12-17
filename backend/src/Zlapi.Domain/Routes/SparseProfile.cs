namespace Zlapi.Domain.Routes;

/// <summary>
/// Fills an elevation profile from a few looked-up points, for an elevation source that answers one point
/// per request (the MET Norway fallback). Samples are evenly spaced along the route, so interpolating by
/// index is interpolating by distance. The result is smoother than the terrain: ascent and steepness come
/// out lower than with a full DEM profile.
/// </summary>
public static class SparseProfile
{
    /// <summary>
    /// Up to <paramref name="max"/> indices into <paramref name="count"/> samples, evenly spread,
    /// always including the first and the last. All indices when <paramref name="count"/> ≤ <paramref name="max"/>.
    /// </summary>
    public static IReadOnlyList<int> PickIndices(int count, int max)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(count);
        ArgumentOutOfRangeException.ThrowIfLessThan(max, 2);
        if (count <= max)
        {
            return Enumerable.Range(0, count).ToList();
        }

        return Enumerable.Range(0, max)
            .Select(i => (int)Math.Round(i * (count - 1) / (double)(max - 1), MidpointRounding.AwayFromZero))
            .Distinct()
            .ToList();
    }

    /// <summary>
    /// Elevations for all <paramref name="count"/> samples from point altitudes of a gridded terrain model
    /// (MET Norway's, roughly 1 km cells). Consecutive equal values are one grid cell, so each run becomes a
    /// single knot at its middle, held flat to the ends; interpolating between the raw values instead would
    /// turn every cell edge into a cliff (a few hundred metres over one step).
    /// </summary>
    public static double[] FromGrid(int count, IReadOnlyList<int> indices, IReadOnlyList<double> values)
    {
        ArgumentNullException.ThrowIfNull(indices);
        ArgumentNullException.ThrowIfNull(values);
        if (indices.Count != values.Count || indices.Count == 0)
        {
            throw new ArgumentException("One value per known index is required.", nameof(indices));
        }

        var knotIdx = new List<int>();
        var knotVal = new List<double>();
        for (var start = 0; start < indices.Count;)
        {
            var end = start;
            while (end + 1 < indices.Count && values[end + 1].Equals(values[start]))
            {
                end++;
            }

            knotIdx.Add((int)Math.Round((indices[start] + indices[end]) / 2.0, MidpointRounding.AwayFromZero));
            knotVal.Add(values[start]);
            start = end + 1;
        }

        if (knotIdx[0] != 0)
        {
            knotIdx.Insert(0, 0);
            knotVal.Insert(0, knotVal[0]);
        }

        if (knotIdx[^1] != count - 1)
        {
            knotIdx.Add(count - 1);
            knotVal.Add(knotVal[^1]);
        }

        return Interpolate(count, knotIdx, knotVal);
    }

    /// <summary>
    /// Elevations for all <paramref name="count"/> samples, linearly interpolated between the known ones.
    /// <paramref name="indices"/> must be ascending, start at 0 and end at <paramref name="count"/> − 1.
    /// </summary>
    public static double[] Interpolate(int count, IReadOnlyList<int> indices, IReadOnlyList<double> values)
    {
        ArgumentNullException.ThrowIfNull(indices);
        ArgumentNullException.ThrowIfNull(values);
        if (indices.Count != values.Count || indices.Count == 0 || indices[0] != 0 || indices[^1] != count - 1)
        {
            throw new ArgumentException("Known indices must cover the first and the last sample, one value each.", nameof(indices));
        }

        var result = new double[count];
        result[0] = values[0];
        for (var k = 1; k < indices.Count; k++)
        {
            int a = indices[k - 1], b = indices[k];
            for (var i = a + 1; i <= b; i++)
            {
                result[i] = values[k - 1] + ((values[k] - values[k - 1]) * (i - a) / (b - a));
            }
        }

        return result;
    }
}
