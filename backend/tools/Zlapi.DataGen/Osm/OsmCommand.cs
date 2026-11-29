using System.Globalization;
using System.Text.Json.Nodes;
using Zlapi.DataGen.Infra;

namespace Zlapi.DataGen.Osm;

/// <summary>
/// T-005 <c>osm</c>: summits, refuges, springs, helipads and roadheads from Overpass, altitudes from the Open-Meteo DEM.
/// Featured summits (T-202) are flagged here too, from <see cref="FeaturedSummits"/>.
/// </summary>
internal sealed class OsmCommand(Http http)
{
    private const long AthosRelation = 2135921;
    private readonly Elevation elevation = new(http);
    private string timestamp = "";

    /// <param name="planOnly">Run the Overpass queries and report how many DEM lookups are still uncached, then stop.</param>
    public async Task RunAsync(bool planOnly, CancellationToken ct)
    {
        // 1. Overpass (cached for 7 days).
        var summits = await CollectSummitsAsync(ct).ConfigureAwait(false);
        var refuges = await CollectRefugesAsync(ct).ConfigureAwait(false);
        var helipads = await CollectHelipadsAsync(ct).ConfigureAwait(false);
        var roadheads = await CollectRoadheadsAsync(ct).ConfigureAwait(false);
        var springs = await CollectSpringsAsync(ct).ConfigureAwait(false);

        var layers = new (string File, List<Row> Rows)[]
        {
            ("refuges.geojson", refuges), ("helipads.geojson", helipads), ("summits.geojson", summits),
            ("springs.geojson", springs), ("roadheads.geojson", roadheads),
        };
        foreach (var (file, rows) in layers)
        {
            Console.WriteLine($"  {file}: {rows.Count} points, {elevation.CountMissing(rows.Select(r => (r.E.Lat, r.E.Lon)))} uncached DEM lookups");
        }

        if (planOnly)
        {
            return;
        }

        // 2. DEM altitudes (Open-Meteo free tier: 10,000 coordinates/day), most rescue-relevant layers first.
        foreach (var (file, rows) in layers)
        {
            var features = file == "summits.geojson"
                ? await SummitFeaturesAsync(rows, ct).ConfigureAwait(false)
                : await ToFeaturesAsync(rows, ct).ConfigureAwait(false);
            Write(file, features);
        }

        Manifest.Update(timestamp);
    }

    private static void Write(string file, List<JsonObject> features)
    {
        JsonOut.WriteFile(Path.Combine(Repo.Data, file), OsmData.FeatureCollection(features));
        var key = file == "summits.geojson" ? "demAltM" : "altM";
        var missing = features.Count(f => f["properties"]![key] is null);
        Console.WriteLine(missing == 0
            ? $"  wrote data/{file}: {features.Count} features"
            : $"  wrote data/{file}: {features.Count} features, INCOMPLETE: {missing} without DEM {key} (Open-Meteo blocked) — not commit-ready");
    }

    private async Task<JsonNode> QueryAsync(string label, string body, CancellationToken ct)
    {
        Console.WriteLine($"overpass: {label}");
        var json = await http.OverpassAsync(OsmData.Header() + OsmData.GreeceArea + body, ct).ConfigureAwait(false);
        var root = JsonNode.Parse(json)!;
        var ts = OsmData.Timestamp(root);
        if (string.CompareOrdinal(ts, timestamp) > 0)
        {
            timestamp = ts;
        }

        return root;
    }

    // ---------------------------------------------------------------- summits

    private async Task<List<Row>> CollectSummitsAsync(CancellationToken ct)
    {
        var root = await QueryAsync(
            "summits by region",
            "(rel(area.gr)[\"boundary\"=\"administrative\"][\"admin_level\"=\"5\"];rel(" + AthosRelation.ToString(CultureInfo.InvariantCulture) + "););" +
            "foreach->.r(.r out tags;.r map_to_area->.a;node(area.a)[\"natural\"=\"peak\"][\"name\"][\"ele\"];out body qt;);",
            ct).ConfigureAwait(false);

        // A peak on a regional border can appear twice; the region with the lowest relation id wins (deterministic).
        var peaks = new Dictionary<long, (OsmElement Peak, long RegionId, (string El, string En) Region)>();
        (long Id, (string El, string En) Names) region = (0, ("", ""));
        foreach (var e in OsmData.Elements(root))
        {
            if (e.Type == "relation")
            {
                region = (e.Id, RegionNames(e));
                continue;
            }

            var ele = OsmData.ParseEle(e.Tag("ele"));
            if (e.Type != "node" || ele is null or <= 0 or > 3000 || !Geo.InGreece(e.Lon, e.Lat))
            {
                continue;
            }

            if (!peaks.TryGetValue(e.Id, out var existing) || region.Id < existing.RegionId)
            {
                peaks[e.Id] = (e, region.Id, region.Names);
            }
        }

        var list = peaks.Values.OrderBy(p => p.Peak.Id).ToList();
        Console.WriteLine($"  {list.Count} named peaks with ele");

        // Featured: curated id → best OSM match.
        var featuredById = new Dictionary<long, string>();
        var nameOverrides = new Dictionary<long, (string El, string En)>();
        foreach (var f in FeaturedSummits.All)
        {
            var hints = f.Hints.Select(Text.Normalize).ToArray();
            var match = f.Node is { } pinned ? list.Select(p => p.Peak).FirstOrDefault(p => p.Id == pinned) : list
                .Select(p => (p.Peak, Dist: Geo.HaversineKm(f.Lat, f.Lon, p.Peak.Lat, p.Peak.Lon)))
                .Where(x => x.Dist <= FeaturedSummits.RadiusKm && !featuredById.ContainsKey(x.Peak.Id))
                .Where(x => AllNames(x.Peak).Any(n => hints.Any(h => n.Contains(h, StringComparison.Ordinal))))
                .OrderBy(x => Math.Abs(OsmData.ParseEle(x.Peak.Tag("ele"))!.Value - f.ApproxEleM) + (x.Dist * 10))
                .ThenBy(x => x.Peak.Id)
                .Select(x => x.Peak)
                .FirstOrDefault();
            if (match is null)
            {
                Console.Error.WriteLine($"  WARN featured '{f.Id}': no OSM peak matched within {FeaturedSummits.RadiusKm} km");
                continue;
            }

            featuredById[match.Id] = f.Id;
            if (f.El is not null || f.En is not null)
            {
                nameOverrides[match.Id] = (f.El ?? f.En!, f.En ?? Text.Elot743(f.El!));
            }

            Console.WriteLine(string.Create(
                CultureInfo.InvariantCulture,
                $"  featured {f.Id,-28} ← n{match.Id} {match.Tag("name")} ({match.Tag("ele")} m, {Geo.HaversineKm(f.Lat, f.Lon, match.Lat, match.Lon):0.0} km off)"));
        }

        // Ids: featured ids are reserved; everyone else gets the slug of the English/transliterated name.
        // On collision the lowest OSM id keeps the plain slug and later ones get "-<osm id>" (stable as OSM grows).
        var taken = new HashSet<string>(featuredById.Values, StringComparer.Ordinal);
        var ids = new Dictionary<long, string>();
        foreach (var (peak, _, _) in list)
        {
            if (featuredById.TryGetValue(peak.Id, out var fid))
            {
                ids[peak.Id] = fid;
                continue;
            }

            var (_, en) = OsmData.Names(peak, "Κορυφή", "Summit");
            var slug = Text.Slug(en);
            if (slug.Length == 0)
            {
                slug = "summit";
            }

            var id = taken.Add(slug) ? slug : $"{slug}-{peak.Id.ToString(CultureInfo.InvariantCulture)}";
            taken.Add(id);
            ids[peak.Id] = id;
        }

        return list.Select(p =>
        {
            var (el, en) = nameOverrides.TryGetValue(p.Peak.Id, out var o) ? o : OsmData.Names(p.Peak, "Κορυφή", "Summit");
            return new Row(ids[p.Peak.Id], p.Peak, el, en, new JsonObject
            {
                ["altM"] = OsmData.ParseEle(p.Peak.Tag("ele"))!.Value,
                ["region"] = OsmData.NamesNode(p.Region.El, p.Region.En),
                ["featured"] = featuredById.ContainsKey(p.Peak.Id),
            });
        }).ToList();
    }

    /// <summary>Summit properties: altM from OSM ele, demAltM from the DEM, then region and featured.</summary>
    private async Task<List<JsonObject>> SummitFeaturesAsync(List<Row> rows, CancellationToken ct)
    {
        var list = rows.OrderBy(r => r.Id, StringComparer.Ordinal).ToList();
        var dem = await elevation.GetAsync(list.Select(r => (r.E.Lat, r.E.Lon)).ToList(), ct).ConfigureAwait(false);
        return list.Select((r, i) => OsmData.PointFeature(r.E.Lat, r.E.Lon, new JsonObject
        {
            ["id"] = r.Id,
            ["names"] = OsmData.NamesNode(r.El, r.En),
            ["altM"] = r.Extra["altM"]!.GetValue<int>(),
            ["demAltM"] = Round(dem[i]),
            ["region"] = r.Extra["region"]!.DeepClone(),
            ["featured"] = r.Extra["featured"]!.GetValue<bool>(),
        })).ToList();
    }

    private static IEnumerable<string> AllNames(OsmElement e) =>
        new[] { e.Tag("name"), e.Tag("name:el"), e.Tag("name:en"), e.Tag("alt_name"), e.Tag("old_name") }
            .Where(n => n is not null)
            .Select(n => Text.Normalize(n!));

    private static (string El, string En) RegionNames(OsmElement rel)
    {
        if (rel.Id == AthosRelation)
        {
            return ("Άγιον Όρος", "Mount Athos");
        }

        var el = rel.Tag("name:el") ?? rel.Tag("name") ?? "";
        var en = rel.Tag("name:en") ?? Text.Elot743(el);
        en = en.Replace("Region of ", "", StringComparison.Ordinal).Replace(" Region", "", StringComparison.Ordinal).Trim();
        return (el, en);
    }

    // ---------------------------------------------------------------- simple point layers

    private async Task<List<Row>> CollectRefugesAsync(CancellationToken ct)
    {
        var root = await QueryAsync(
            "refuges",
            "(nwr(area.gr)[\"tourism\"=\"alpine_hut\"];nwr(area.gr)[\"tourism\"=\"wilderness_hut\"];" +
            "nwr(area.gr)[\"amenity\"=\"shelter\"][\"shelter_type\"!~\"^(public_transport|picnic_shelter|sun_shelter|changing_rooms|field_shelter|gazebo|smoking_shelter)$\"];);" +
            "out tags center qt;",
            ct).ConfigureAwait(false);

        var rows = Located(root).Select(e =>
        {
            var hut = e.Tag("tourism") == "alpine_hut";
            var (el, en) = hut ? OsmData.Names(e, "Καταφύγιο", "Mountain hut") : OsmData.Names(e, "Στέγαστρο", "Shelter");
            return new Row("refuge-" + e.Ref, e, el, en, new JsonObject
            {
                ["staffed"] = hut ? true : null,
                ["kind"] = hut ? "alpine_hut" : "shelter",
            });
        });
        return rows.ToList();
    }

    private async Task<List<Row>> CollectSpringsAsync(CancellationToken ct)
    {
        var root = await QueryAsync(
            "springs",
            "(nwr(area.gr)[\"natural\"=\"spring\"];nwr(area.gr)[\"amenity\"=\"drinking_water\"];);out tags center qt;",
            ct).ConfigureAwait(false);

        var rows = Located(root).Select(e =>
        {
            var spring = e.Tag("natural") == "spring";
            var (el, en) = spring ? OsmData.Names(e, "Πηγή", "Spring") : OsmData.Names(e, "Βρύση", "Drinking water");
            return new Row("spring-" + e.Ref, e, el, en, new JsonObject { ["kind"] = spring ? "spring" : "drinking_water" });
        });
        return rows.ToList();
    }

    private async Task<List<Row>> CollectHelipadsAsync(CancellationToken ct)
    {
        var root = await QueryAsync("helipads", "nwr(area.gr)[\"aeroway\"=\"helipad\"];out tags center qt;", ct).ConfigureAwait(false);
        var rows = Located(root).Select(e =>
        {
            var (el, en) = OsmData.Names(e, "Ελικοδρόμιο", "Helipad");
            return new Row("helipad-" + e.Ref, e, el, en, []);
        });
        return rows.ToList();
    }

    /// <summary>
    /// Roadheads (PLAN.md §11.8, provisional H5): trailheads ∪ parking within 200 m of a path/footway/track ∪
    /// village/hamlet nodes, deduplicated within 100 m preferring trailhead &gt; parking &gt; settlement.
    /// </summary>
    private async Task<List<Row>> CollectRoadheadsAsync(CancellationToken ct)
    {
        var a = await QueryAsync(
            "trailheads + settlements",
            "(nwr(area.gr)[\"highway\"=\"trailhead\"];node(area.gr)[\"place\"~\"^(village|hamlet)$\"][\"name\"];);out tags center qt;",
            ct).ConfigureAwait(false);
        var b = await QueryAsync(
            "parking near paths",
            "nwr(area.gr)[\"amenity\"=\"parking\"][\"access\"!~\"^(private|no|customers)$\"]->.pk;" +
            "way(around.pk:200)[\"highway\"~\"^(path|footway|track)$\"]->.w;nwr.pk(around.w:200);out tags center qt;",
            ct).ConfigureAwait(false);

        var candidates = new List<(int Priority, Row Row)>();
        foreach (var e in Located(a).Concat(Located(b)))
        {
            var (priority, source) = e.Tag("highway") == "trailhead" ? (0, "trailhead")
                : e.Tag("amenity") == "parking" ? (1, "parking")
                : (2, "settlement");
            var (el, en) = source switch
            {
                "trailhead" => OsmData.Names(e, "Αφετηρία μονοπατιού", "Trailhead"),
                "parking" => OsmData.Names(e, "Χώρος στάθμευσης", "Parking"),
                _ => OsmData.Names(e, "Οικισμός", "Settlement"),
            };
            candidates.Add((priority, new Row("roadhead-" + e.Ref, e, el, en, new JsonObject { ["source"] = source })));
        }

        // Greedy dedup on a ~110 m grid: higher priority first, then id.
        var kept = new List<Row>();
        var grid = new Dictionary<(int, int), List<Row>>();
        const double Cell = 0.001;
        foreach (var (_, row) in candidates.DistinctBy(c => c.Row.Id).OrderBy(c => c.Priority).ThenBy(c => c.Row.Id, StringComparer.Ordinal))
        {
            var cx = (int)Math.Floor(row.E.Lon / Cell);
            var cy = (int)Math.Floor(row.E.Lat / Cell);
            var clash = false;
            for (var dx = -2; dx <= 2 && !clash; dx++)
            {
                for (var dy = -2; dy <= 2 && !clash; dy++)
                {
                    if (grid.TryGetValue((cx + dx, cy + dy), out var near))
                    {
                        clash = near.Any(o => Geo.HaversineKm(o.E.Lat, o.E.Lon, row.E.Lat, row.E.Lon) < 0.1);
                    }
                }
            }

            if (clash)
            {
                continue;
            }

            kept.Add(row);
            if (!grid.TryGetValue((cx, cy), out var bucket))
            {
                grid[(cx, cy)] = bucket = [];
            }

            bucket.Add(row);
        }

        Console.WriteLine($"  roadheads: {candidates.Count} candidates → {kept.Count} after 100 m dedup");
        return kept;
    }

    private static IEnumerable<OsmElement> Located(JsonNode root) =>
        OsmData.Elements(root).Where(e => !double.IsNaN(e.Lat) && Geo.InGreece(e.Lon, e.Lat));

    private async Task<List<JsonObject>> ToFeaturesAsync(IEnumerable<Row> rows, CancellationToken ct)
    {
        var list = rows.DistinctBy(r => r.Id).OrderBy(r => r.Id, StringComparer.Ordinal).ToList();
        var alt = await elevation.GetAsync(list.Select(r => (r.E.Lat, r.E.Lon)).ToList(), ct).ConfigureAwait(false);
        var features = new List<JsonObject>(list.Count);
        for (var i = 0; i < list.Count; i++)
        {
            var r = list[i];
            var props = new JsonObject
            {
                ["id"] = r.Id,
                ["names"] = OsmData.NamesNode(r.El, r.En),
                ["altM"] = Round(alt[i]),
            };
            foreach (var (k, v) in r.Extra.ToList())
            {
                r.Extra.Remove(k);
                props[k] = v;
            }

            features.Add(OsmData.PointFeature(r.E.Lat, r.E.Lon, props));
        }

        return features;
    }

    private static int? Round(double? v) => v is { } d ? (int)Math.Round(d, MidpointRounding.AwayFromZero) : null;

    private sealed record Row(string Id, OsmElement E, string El, string En, JsonObject Extra);
}
