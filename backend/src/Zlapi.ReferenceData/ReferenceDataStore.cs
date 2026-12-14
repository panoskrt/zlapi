using NetTopologySuite.Geometries;
using NetTopologySuite.Index.Strtree;
using Zlapi.Domain.Geo;
using Zlapi.Domain.Routes;
using Zlapi.Domain.Weather;

namespace Zlapi.ReferenceData;

/// <summary>Immutable in-memory reference data with spatial indexes. Thread-safe for reads.</summary>
public sealed class ReferenceDataStore
{
    private const double MaxSearchRadiusM = 250_000;
    private static readonly GeometryFactory Factory = new(new PrecisionModel(), 4326);

    private readonly Dictionary<string, Summit> _summitsById;
    private readonly List<(Summit Summit, IReadOnlyList<string> Keys)> _summitKeys;
    private readonly Dictionary<PointKind, STRtree<RefPoint>> _trees = [];
    private readonly Dictionary<PointKind, List<RefPoint>> _byKind;

    public ReferenceDataStore(
        IReadOnlyList<Summit> summits,
        IReadOnlyList<RefPoint> points,
        IReadOnlyList<Species> species,
        bool speciesProvisional,
        IReadOnlyList<HerdZoneData> herdZones,
        IReadOnlyList<Text> defaultHerdGuidance,
        ScoringRules scoring,
        IReadOnlyList<GradeRule> grades,
        Manifest manifest)
    {
        ArgumentNullException.ThrowIfNull(summits);
        ArgumentNullException.ThrowIfNull(points);
        Summits = summits;
        Points = points;
        Species = species;
        SpeciesProvisional = speciesProvisional;
        HerdZones = herdZones;
        DefaultHerdGuidance = defaultHerdGuidance;
        Scoring = scoring;
        Grades = grades;
        Manifest = manifest;
        _summitsById = summits.ToDictionary(s => s.Id, StringComparer.Ordinal);
        _summitKeys = summits.Select(s => (s, TextSearch.Keys(s.Names.El, s.Names.En, s.Id.Replace('-', ' ')))).ToList();
        _byKind = points.GroupBy(p => p.Kind).ToDictionary(g => g.Key, g => g.ToList());
        foreach (var (kind, list) in _byKind)
        {
            var tree = new STRtree<RefPoint>();
            foreach (var p in list)
            {
                tree.Insert(new Envelope(p.Grid.X, p.Grid.X, p.Grid.Y, p.Grid.Y), p);
            }

            tree.Build();
            _trees[kind] = tree;
        }
    }

    public IReadOnlyList<Summit> Summits { get; }

    public IReadOnlyList<RefPoint> Points { get; }

    public IReadOnlyList<Species> Species { get; }

    public bool SpeciesProvisional { get; }

    public IReadOnlyList<HerdZoneData> HerdZones { get; }

    public IReadOnlyList<Text> DefaultHerdGuidance { get; }

    public ScoringRules Scoring { get; }

    public IReadOnlyList<GradeRule> Grades { get; }

    public Manifest Manifest { get; }

    public Summit? FindSummit(string id) => _summitsById.GetValueOrDefault(id);

    /// <summary>Accent-insensitive search on Greek/Latin names, optional bbox and featured filters.</summary>
    public IReadOnlyList<Summit> SearchSummits(string? query, (double MinLon, double MinLat, double MaxLon, double MaxLat)? bbox, bool? featured, int limit = 100)
    {
        IEnumerable<(Summit Summit, int Rank)> hits = _summitKeys.Select(x =>
            (x.Summit, Rank: string.IsNullOrWhiteSpace(query) ? 0 : TextSearch.MatchRank(x.Keys, query) ?? -1))
            .Where(x => x.Rank >= 0);
        if (bbox is { } b)
        {
            hits = hits.Where(x => x.Summit.Lon >= b.MinLon && x.Summit.Lon <= b.MaxLon && x.Summit.Lat >= b.MinLat && x.Summit.Lat <= b.MaxLat);
        }

        if (featured is { } f)
        {
            hits = hits.Where(x => x.Summit.Featured == f);
        }

        return hits.OrderBy(x => x.Rank)
            .ThenByDescending(x => x.Summit.Featured)
            .ThenByDescending(x => x.Summit.AltM)
            .ThenBy(x => x.Summit.Id, StringComparer.Ordinal)
            .Take(limit)
            .Select(x => x.Summit)
            .ToList();
    }

    /// <summary>Nearest point of a kind by projected distance (STRtree with an expanding search window).</summary>
    public RefPoint? Nearest(PointKind kind, GeoPoint from)
    {
        if (!_trees.TryGetValue(kind, out var tree))
        {
            return null;
        }

        var g = Projections.ToGrid(from);
        for (var r = 2_000.0; r <= MaxSearchRadiusM * 2; r *= 2)
        {
            var candidates = tree.Query(new Envelope(g.X - r, g.X + r, g.Y - r, g.Y + r));
            var best = candidates.Select(p => (Point: p, D: p.Grid.DistanceTo(g)))
                .Where(x => x.D <= r)
                .OrderBy(x => x.D)
                .ThenBy(x => x.Point.Id, StringComparer.Ordinal)
                .FirstOrDefault();
            if (best.Point is not null)
            {
                return best.Point;
            }
        }

        return null;
    }

    /// <summary>Every point of a kind within <paramref name="maxMetres"/> (projected distance), nearest first.</summary>
    public IReadOnlyList<RefPoint> Within(PointKind kind, GeoPoint from, double maxMetres)
    {
        if (!_trees.TryGetValue(kind, out var tree))
        {
            return [];
        }

        var g = Projections.ToGrid(from);
        return tree.Query(new Envelope(g.X - maxMetres, g.X + maxMetres, g.Y - maxMetres, g.Y + maxMetres))
            .Select(p => (Point: p, D: p.Grid.DistanceTo(g)))
            .Where(x => x.D <= maxMetres)
            .OrderBy(x => x.D)
            .ThenBy(x => x.Point.Id, StringComparer.Ordinal)
            .Select(x => x.Point)
            .ToList();
    }

    /// <summary>Brute-force nearest (used to verify the index in tests).</summary>
    internal RefPoint? NearestBruteForce(PointKind kind, GeoPoint from)
    {
        var g = Projections.ToGrid(from);
        return _byKind.TryGetValue(kind, out var list)
            ? list.OrderBy(p => p.Grid.DistanceTo(g)).ThenBy(p => p.Id, StringComparer.Ordinal).FirstOrDefault()
            : null;
    }

    /// <summary>The highest-risk herd zone covering the point, if any.</summary>
    public HerdZoneData? HerdZoneAt(GeoPoint p)
    {
        var pt = Factory.CreatePoint(new Coordinate(p.Lon, p.Lat));
        return HerdZones.Where(z => z.Area.Covers(pt))
            .OrderBy(z => Domain.Wildlife.RiskCodes.HerdRank(z.Risk))
            .ThenBy(z => z.Id, StringComparer.Ordinal)
            .FirstOrDefault();
    }

    /// <summary>The nearest refuge within <paramref name="maxMetres"/> of any of the given points, with that point's index.</summary>
    public (RefPoint Refuge, int Index)? NearestRefugeAlong(IReadOnlyList<GeoPoint> points, double maxMetres)
    {
        ArgumentNullException.ThrowIfNull(points);
        if (!_trees.TryGetValue(PointKind.Refuge, out var tree))
        {
            return null;
        }

        (RefPoint Refuge, int Index, double D)? best = null;
        for (var i = 0; i < points.Count; i++)
        {
            var g = Projections.ToGrid(points[i]);
            foreach (var p in tree.Query(new Envelope(g.X - maxMetres, g.X + maxMetres, g.Y - maxMetres, g.Y + maxMetres)))
            {
                var d = p.Grid.DistanceTo(g);
                if (d <= maxMetres && (best is null || d < best.Value.D))
                {
                    best = (p, i, d);
                }
            }
        }

        return best is { } b ? (b.Refuge, b.Index) : null;
    }
}
