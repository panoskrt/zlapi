using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using System.Xml;
using NetTopologySuite.Geometries;
using NetTopologySuite.Simplify;
using Zlapi.DataGen.Infra;
using Zlapi.DataGen.Osm;

namespace Zlapi.DataGen.Fixtures;

/// <summary>
/// T-106 <c>fixtures</c>: GPX 1.1 reference routes from OSM hiking relations plus <c>expected.json</c>.
/// Metrics follow PLAN.md §11.1: EPSG:2100, Douglas–Peucker 5 m, 25 m resampling, DEM elevation,
/// 3-point moving median, 5 m hysteresis for ascent.
/// </summary>
internal sealed class FixturesCommand(Http http)
{
    private const double SampleSpacingM = 25;
    private const double SimplifyToleranceM = 5;
    private const double HysteresisM = 5;
    private readonly Elevation elevation = new(http);

    public async Task RunAsync(CancellationToken ct)
    {
        Directory.CreateDirectory(Repo.FixturesGpx);
        var routes = new JsonArray();
        foreach (var spec in RouteSpecs.All)
        {
            var track = await BuildTrackAsync(spec, ct).ConfigureAwait(false);
            WriteGpx(Path.Combine(Repo.FixturesGpx, spec.File), spec, track);
            var (distanceKm, ascentM) = await MetricsAsync(track, ct).ConfigureAwait(false);
            if (distanceKm > 50)
            {
                throw new InvalidDataException($"{spec.File}: {distanceKm} km exceeds the 50 km day-hike limit");
            }

            Console.WriteLine(string.Create(
                CultureInfo.InvariantCulture,
                $"  {spec.File,-40} {track.Count,5} pts {distanceKm,6:0.00} km +{(ascentM is null ? "? m (INCOMPLETE: DEM blocked)" : ascentM + " m")}"));
            routes.Add(new JsonObject
            {
                ["file"] = spec.File,
                ["name"] = spec.Name,
                ["distanceKm"] = distanceKm,
                ["ascentM"] = ascentM,
                ["referenceTimeMin"] = null,
                ["source"] = "osm relation " + string.Join(" + ", spec.Relations.Select(r => r.ToString(CultureInfo.InvariantCulture)))
                    + (spec.ExtraPathsBbox is null ? "" : " + osm paths"),
            });
        }

        JsonOut.WriteFile(Path.Combine(Repo.FixturesGpx, "expected.json"), new JsonObject { ["routes"] = routes });
        Manifest.Update(null);
    }

    private async Task<List<(double Lat, double Lon)>> BuildTrackAsync(RouteSpecs.Spec spec, CancellationToken ct)
    {
        var rels = string.Join(',', spec.Relations.Select(r => r.ToString(CultureInfo.InvariantCulture)));
        var extra = spec.ExtraPathsBbox is { } b
            ? string.Create(CultureInfo.InvariantCulture, $"way({b[0]},{b[1]},{b[2]},{b[3]})[\"highway\"~\"^(path|footway|steps)$\"];")
            : "";
        var query = OsmData.Header(300) + $"rel(id:{rels})->.r;.r out body qt;(way(r.r);{extra})->.all;.all out body qt;node(w.all);out skel qt;";
        var root = JsonNode.Parse(await http.OverpassAsync(query, ct).ConfigureAwait(false))!;

        var coords = new Dictionary<long, (double Lat, double Lon)>();
        var ways = new List<(long Id, long[] Nodes)>();
        var members = new HashSet<long>();
        foreach (var e in root["elements"]!.AsArray())
        {
            if (e!["type"]!.GetValue<string>() == "node")
            {
                coords[e["id"]!.GetValue<long>()] = (e["lat"]!.GetValue<double>(), e["lon"]!.GetValue<double>());
            }
            else if (e["type"]!.GetValue<string>() == "way")
            {
                ways.Add((e["id"]!.GetValue<long>(), e["nodes"]!.AsArray().Select(n => n!.GetValue<long>()).ToArray()));
            }
            else if (e["type"]!.GetValue<string>() == "relation")
            {
                members.UnionWith(e["members"]!.AsArray().Where(m => m!["type"]!.GetValue<string>() == "way").Select(m => m!["ref"]!.GetValue<long>()));
            }
        }

        var graph = new Dictionary<long, List<(long To, double Km)>>();
        // Extra bbox paths only bridge gaps (e.g. the last metres to a summit): they cost 5× so the relation is preferred.
        foreach (var (wayId, w) in ways.OrderBy(w => w.Id))
        {
            var penalty = members.Contains(wayId) ? 1.0 : 5.0;
            for (var i = 1; i < w.Length; i++)
            {
                if (!coords.TryGetValue(w[i - 1], out var a) || !coords.TryGetValue(w[i], out var c))
                {
                    continue;
                }

                var km = Geo.HaversineKm(a.Lat, a.Lon, c.Lat, c.Lon) * penalty;
                Edge(graph, w[i - 1], w[i], km);
                Edge(graph, w[i], w[i - 1], km);
            }
        }

        var stops = new[] { spec.From }.Concat(spec.Via ?? []).Append(spec.To).Select(p => Nearest(graph.Keys, coords, p, spec.File)).ToList();
        var path = new List<long> { stops[0] };
        for (var i = 1; i < stops.Count; i++)
        {
            var leg = ShortestPath(graph, stops[i - 1], stops[i]) ?? throw new InvalidDataException($"{spec.File}: stops {i - 1}→{i} are not connected");
            path.AddRange(leg.Skip(1));
        }

        // Via points may sit at the end of a short spur (e.g. a refuge beside the trail): drop any out-and-back loop.
        var clean = new List<long>();
        var index = new Dictionary<long, int>();
        foreach (var n in path)
        {
            if (index.TryGetValue(n, out var first))
            {
                foreach (var removed in clean.Skip(first + 1))
                {
                    index.Remove(removed);
                }

                clean.RemoveRange(first + 1, clean.Count - first - 1);
                continue;
            }

            index[n] = clean.Count;
            clean.Add(n);
        }

        return clean.Select(n => coords[n]).ToList();
    }

    private static void Edge(Dictionary<long, List<(long, double)>> g, long a, long b, double km)
    {
        if (!g.TryGetValue(a, out var list))
        {
            g[a] = list = [];
        }

        list.Add((b, km));
    }

    private static long Nearest(IEnumerable<long> nodes, Dictionary<long, (double Lat, double Lon)> coords, (double Lat, double Lon) p, string file)
    {
        var best = nodes.Select(n => (n, Km: Geo.HaversineKm(p.Lat, p.Lon, coords[n].Lat, coords[n].Lon)))
            .OrderBy(x => x.Km).ThenBy(x => x.n).First();
        if (best.Km > 0.5)
        {
            throw new InvalidDataException(string.Create(CultureInfo.InvariantCulture, $"{file}: nearest route node is {best.Km:0.00} km from the endpoint"));
        }

        return best.n;
    }

    private static List<long>? ShortestPath(Dictionary<long, List<(long To, double Km)>> g, long start, long goal)
    {
        var dist = new Dictionary<long, double> { [start] = 0 };
        var prev = new Dictionary<long, long>();
        var queue = new PriorityQueue<long, double>();
        queue.Enqueue(start, 0);
        while (queue.TryDequeue(out var node, out var d))
        {
            if (node == goal)
            {
                break;
            }

            if (d > dist[node])
            {
                continue;
            }

            foreach (var (to, km) in g[node])
            {
                var nd = d + km;
                if (nd < dist.GetValueOrDefault(to, double.MaxValue))
                {
                    dist[to] = nd;
                    prev[to] = node;
                    queue.Enqueue(to, nd);
                }
            }
        }

        if (!dist.ContainsKey(goal))
        {
            return null;
        }

        var path = new List<long> { goal };
        while (path[^1] != start)
        {
            path.Add(prev[path[^1]]);
        }

        path.Reverse();
        return path;
    }

    private async Task<(double DistanceKm, int? AscentM)> MetricsAsync(List<(double Lat, double Lon)> track, CancellationToken ct)
    {
        var factory = new GeometryFactory();
        var projected = track.Select(p =>
        {
            var (x, y) = Geo.ToGrid(p.Lon, p.Lat);
            return new Coordinate(x, y);
        }).ToArray();
        var simplified = (LineString)DouglasPeuckerSimplifier.Simplify(factory.CreateLineString(projected), SimplifyToleranceM);
        var pts = simplified.Coordinates;

        // Resample every 25 m along the simplified line (plus the final point).
        var samples = new List<(double Lat, double Lon)>();
        var carried = 0.0;
        var total = 0.0;
        AddSample(samples, pts[0]);
        for (var i = 1; i < pts.Length; i++)
        {
            var seg = pts[i - 1].Distance(pts[i]);
            total += seg;
            var t = SampleSpacingM - carried;
            while (t <= seg)
            {
                var f = t / seg;
                AddSample(samples, new Coordinate(pts[i - 1].X + ((pts[i].X - pts[i - 1].X) * f), pts[i - 1].Y + ((pts[i].Y - pts[i - 1].Y) * f)));
                t += SampleSpacingM;
            }

            carried = seg - (t - SampleSpacingM);
        }

        if (carried > 0.01)
        {
            AddSample(samples, pts[^1]);
        }

        var dem = await elevation.GetAsync(samples, ct).ConfigureAwait(false);
        var distanceKm = Math.Round(total / 1000, 2, MidpointRounding.AwayFromZero);
        if (dem.Any(h => h is null))
        {
            return (distanceKm, null);
        }

        var raw = dem.Select(h => h!.Value).ToArray();
        var smooth = (double[])raw.Clone();
        for (var i = 1; i < raw.Length - 1; i++)
        {
            double[] w = [raw[i - 1], raw[i], raw[i + 1]];
            Array.Sort(w);
            smooth[i] = w[1];
        }

        var ascent = 0.0;
        var reference = smooth[0];
        foreach (var h in smooth)
        {
            if (h - reference >= HysteresisM)
            {
                ascent += h - reference;
                reference = h;
            }
            else if (reference - h >= HysteresisM)
            {
                reference = h;
            }
        }

        return (distanceKm, (int)Math.Round(ascent, MidpointRounding.AwayFromZero));
    }

    private static void AddSample(List<(double Lat, double Lon)> samples, Coordinate c)
    {
        var (lon, lat) = Geo.FromGrid(c.X, c.Y);
        samples.Add((Geo.Round6(lat), Geo.Round6(lon)));
    }

    private static void WriteGpx(string path, RouteSpecs.Spec spec, List<(double Lat, double Lon)> track)
    {
        const string Ns = "http://www.topografix.com/GPX/1/1";
        var settings = new XmlWriterSettings { Indent = true, IndentChars = "  ", NewLineChars = "\n", Encoding = JsonOut.Utf8NoBom };
        using var stream = new MemoryStream();
        using (var w = XmlWriter.Create(stream, settings))
        {
            w.WriteStartDocument();
            w.WriteStartElement("gpx", Ns);
            w.WriteAttributeString("version", "1.1");
            w.WriteAttributeString("creator", "zlapi-datagen");
            w.WriteStartElement("metadata", Ns);
            w.WriteElementString("name", Ns, spec.Name);
            w.WriteStartElement("copyright", Ns);
            w.WriteAttributeString("author", "OpenStreetMap contributors");
            w.WriteElementString("license", Ns, "https://opendatacommons.org/licenses/odbl/1-0/");
            w.WriteEndElement();
            foreach (var rel in spec.Relations)
            {
                w.WriteStartElement("link", Ns);
                w.WriteAttributeString("href", "https://www.openstreetmap.org/relation/" + rel.ToString(CultureInfo.InvariantCulture));
                w.WriteElementString("text", Ns, "OpenStreetMap relation " + rel.ToString(CultureInfo.InvariantCulture));
                w.WriteEndElement();
            }

            w.WriteEndElement();
            w.WriteStartElement("trk", Ns);
            w.WriteElementString("name", Ns, spec.Name);
            w.WriteStartElement("trkseg", Ns);
            foreach (var (lat, lon) in track)
            {
                w.WriteStartElement("trkpt", Ns);
                w.WriteAttributeString("lat", Geo.Round6(lat).ToString("0.######", CultureInfo.InvariantCulture));
                w.WriteAttributeString("lon", Geo.Round6(lon).ToString("0.######", CultureInfo.InvariantCulture));
                w.WriteEndElement();
            }

            w.WriteEndElement();
            w.WriteEndElement();
            w.WriteEndElement();
            w.WriteEndDocument();
        }

        var text = Encoding.UTF8.GetString(stream.ToArray()).TrimEnd() + "\n";
        File.WriteAllText(path, text, JsonOut.Utf8NoBom);
    }
}
