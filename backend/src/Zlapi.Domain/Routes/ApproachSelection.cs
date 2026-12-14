using Zlapi.Domain.Geo;

namespace Zlapi.Domain.Routes;

/// <summary>Where a road access point comes from (§11.8). Settlements are the least precise start.</summary>
public enum ApproachSource
{
    Trailhead,
    Parking,
    Settlement,
}

/// <summary>A road access point that could start a hike to a summit.</summary>
public sealed record ApproachCandidate(string Id, GeoPoint Point, ApproachSource Source);

/// <summary>A chosen start, with its straight-line distance and the bearing from the summit towards it.</summary>
public sealed record Approach(ApproachCandidate Start, double StraightKm, double BearingDeg);

/// <summary>
/// Picks a few distinct starts for suggested summit routes: the nearest road access points,
/// each from a different side of the mountain, preferring trailheads and parking over villages.
/// </summary>
public static class ApproachSelection
{
    /// <summary>Starts farther than this (straight line) are not suggested.</summary>
    public const double MaxStraightKm = 10;

    /// <summary>Starts closer than this are a drive to the top, not a hike.</summary>
    public const double MinStraightKm = 0.3;

    /// <summary>Two starts must approach from directions at least this far apart.</summary>
    public const double MinSeparationDeg = 60;

    public const int MaxApproaches = 3;

    /// <summary>A settlement counts as this much farther when ranking, so a trailhead nearby wins.</summary>
    public const double SettlementPenalty = 1.5;

    public static IReadOnlyList<Approach> Select(GeoPoint summit, IEnumerable<ApproachCandidate> candidates, int max = MaxApproaches)
    {
        ArgumentNullException.ThrowIfNull(candidates);
        var ranked = candidates
            .Select(c => new Approach(c, Spherical.HaversineKm(summit, c.Point), Spherical.InitialBearingDeg(summit, c.Point)))
            .Where(a => a.StraightKm >= MinStraightKm && a.StraightKm <= MaxStraightKm)
            .OrderBy(a => a.StraightKm * (a.Start.Source == ApproachSource.Settlement ? SettlementPenalty : 1))
            .ThenBy(a => a.Start.Id, StringComparer.Ordinal);

        var picked = new List<Approach>();
        foreach (var a in ranked)
        {
            if (picked.Count >= max)
            {
                break;
            }

            if (picked.All(p => AngleBetween(p.BearingDeg, a.BearingDeg) >= MinSeparationDeg))
            {
                picked.Add(a);
            }
        }

        return picked;
    }

    /// <summary>Smallest angle between two bearings, 0–180 degrees.</summary>
    public static double AngleBetween(double a, double b)
    {
        var d = Math.Abs(a - b) % 360;
        return d > 180 ? 360 - d : d;
    }
}
