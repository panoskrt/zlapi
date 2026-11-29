using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Xml.Linq;
using Json.Schema;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Prepared;
using Zlapi.DataGen.Infra;

namespace Zlapi.DataGen.Validation;

/// <summary>
/// <c>validate</c>: every data file against its JSON Schema (draft 2020-12), unique ids, Greece bbox, non-null altM,
/// geometry validity, the ≥5×5 km herd-zone rule, climatology coverage, fixtures, and the T-005/T-202 acceptance counts.
/// </summary>
internal static class ValidateCommand
{
    private const double CellM = 5000;
    private static readonly GeometryFactory Factory = new();

    /// <param name="strict">Also fail on gaps that only the DEM / archive (Open-Meteo) can fill.</param>
    public static bool Run(bool strict = false)
    {
        var errors = new List<string>();
        var pending = new List<string>();
        var schemas = new Dictionary<string, JsonSchema>(StringComparer.Ordinal);
        JsonSchema Schema(string kind)
        {
            if (!schemas.TryGetValue(kind, out var s))
            {
                var path = Path.Combine(Repo.Schemas, kind + ".schema.json");
                s = JsonSchema.FromText(File.ReadAllText(path));
                schemas[kind] = s;
            }

            return s;
        }

        void Check(string relPath, string kind)
        {
            var path = Path.Combine(Repo.Root, relPath);
            if (!File.Exists(path))
            {
                errors.Add($"{relPath}: missing");
                return;
            }

            using var doc = JsonDocument.Parse(File.ReadAllText(path));
            var result = Schema(kind).Evaluate(doc.RootElement, new EvaluationOptions { OutputFormat = OutputFormat.List });
            if (!result.IsValid)
            {
                var details = (result.Details ?? []).Where(d => d.Errors is { Count: > 0 }).Take(10)
                    .Select(d => $"{d.InstanceLocation}: {string.Join("; ", d.Errors!.Values)}");
                errors.Add($"{relPath}: schema {kind} failed → {string.Join(" | ", details)}");
            }
        }

        string[] pointFiles = ["summits", "refuges", "springs", "helipads", "roadheads"];
        foreach (var kind in pointFiles)
        {
            Check($"data/{kind}.geojson", kind);
        }

        Check("data/manifest.json", "manifest");
        Check("data/species.json", "species");
        Check("data/herd-zones.geojson", "herd-zones");
        Check("data/scoring.json", "scoring");
        Check("data/grades.json", "grades");
        Check("fixtures/gpx/expected.json", "fixtures-expected");
        foreach (var file in Directory.GetFiles(Repo.Climatology, "*.json").Order(StringComparer.Ordinal))
        {
            Check(Path.GetRelativePath(Repo.Root, file), "climatology");
        }

        try
        {
            SemanticChecks(pointFiles, errors, pending);
        }
        catch (Exception ex) when (ex is InvalidOperationException or NullReferenceException or InvalidDataException or KeyNotFoundException)
        {
            errors.Add($"semantic checks aborted: {ex.Message}");
        }

        foreach (var e in errors)
        {
            Console.Error.WriteLine("  FAIL " + e);
        }

        foreach (var p in pending)
        {
            Console.WriteLine((strict ? "  FAIL " : "  PENDING ") + p);
        }

        if (pending.Count > 0)
        {
            Console.WriteLine($"  {pending.Count} item(s) wait for Open-Meteo (DEM / archive); resume with `dotnet run --project backend/tools/Zlapi.DataGen -- all`.");
        }

        var ok = errors.Count == 0 && (!strict || pending.Count == 0);
        Console.WriteLine(ok ? "  validate: OK" : $"  validate: {errors.Count + (strict ? pending.Count : 0)} problem(s)");
        return ok;
    }

    private static void SemanticChecks(string[] pointFiles, List<string> errors, List<string> pending)
    {
        var counts = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var kind in pointFiles)
        {
            var features = JsonOut.ReadFile(Path.Combine(Repo.Data, kind + ".geojson"))["features"]!.AsArray();
            counts[kind] = features.Count;
            UniqueIds($"data/{kind}.geojson", features.Select(f => f!["properties"]!["id"]!.GetValue<string>()), errors);
            var nullAlt = features.Count(f => f!["properties"]!["altM"] is null || (kind == "summits" && f["properties"]!["demAltM"] is null));
            if (nullAlt > 0)
            {
                // Springs and road access points get their altitude from the DEM only; everything else must have one.
                (kind is "springs" or "roadheads" ? pending : errors).Add($"data/{kind}.geojson: {nullAlt} features with null altM/demAltM");
            }

            foreach (var f in features)
            {
                var id = f!["properties"]!["id"]!.GetValue<string>();
                InBbox($"data/{kind}.geojson {id}", f["geometry"]!["coordinates"], errors);
            }
        }

        // T-005 / T-202 acceptance.
        var summits = JsonOut.ReadFile(Path.Combine(Repo.Data, "summits.geojson"))["features"]!.AsArray().Select(f => f!["properties"]!).ToList();
        MinCount("summits", counts["summits"], 500, errors);
        MinCount("refuges", counts["refuges"], 50, errors);
        MinCount("roadheads", counts["roadheads"], 1000, errors);
        var featured = summits.Where(p => p["featured"]!.GetValue<bool>()).Select(p => p["id"]!.GetValue<string>()).ToHashSet(StringComparer.Ordinal);
        MinCount("featured summits", featured.Count, 40, errors);
        var mytikas = summits.FirstOrDefault(p => p["id"]!.GetValue<string>() == "olympus-mytikas");
        if (mytikas is null || mytikas["altM"]!.GetValue<int>() is < 2900 or > 2920)
        {
            errors.Add("summits: olympus-mytikas missing or altM outside 2900–2920");
        }

        // Climatology: exactly one complete file per featured summit.
        var climaFiles = Directory.GetFiles(Repo.Climatology, "*.json").Select(p => Path.GetFileNameWithoutExtension(p)!).ToHashSet(StringComparer.Ordinal);
        var missingClimatology = featured.Where(id => !climaFiles.Contains(id)).Order(StringComparer.Ordinal).ToList();
        if (missingClimatology.Count > 0)
        {
            pending.Add($"climatology: {missingClimatology.Count} of {featured.Count} featured summits have no file yet");
        }

        foreach (var id in climaFiles)
        {
            var c = JsonOut.ReadFile(Path.Combine(Repo.Climatology, id + ".json"));
            if (!featured.Contains(id) || c["summitId"]!.GetValue<string>() != id)
            {
                errors.Add($"climatology/{id}.json: not a featured summit or summitId mismatch");
            }

            var days = c["days"]!.AsArray();
            for (var i = 0; i < days.Count; i++)
            {
                var d = days[i]!;
                if (d["doy"]!.GetValue<int>() != i + 1 || !Ordered(d["tempMaxC"]!) || !Ordered(d["windMaxKmh"]!))
                {
                    errors.Add($"climatology/{id}.json: day {i + 1} out of order or p10>p50>p90 violated");
                    break;
                }
            }
        }

        // Species: unique ids, bbox, valid regions, sane bands.
        var species = JsonOut.ReadFile(Path.Combine(Repo.Data, "species.json"))["species"]!.AsArray();
        UniqueIds("data/species.json", species.Select(s => s!["id"]!.GetValue<string>()), errors);
        foreach (var s in species)
        {
            var id = s!["id"]!.GetValue<string>();
            InBbox($"species {id}", s["regions"]!["coordinates"], errors);
            var geom = ToGeometry(s["regions"]!, project: false);
            if (!geom.IsValid)
            {
                errors.Add($"species {id}: regions geometry is invalid");
            }

            var band = s["altBandM"]!.AsArray();
            if (band[0]!.GetValue<int>() >= band[1]!.GetValue<int>())
            {
                errors.Add($"species {id}: altBandM min >= max");
            }

            if (s["months"]!.AsArray().Select(m => m!.GetValue<int>()).Distinct().Count() != s["months"]!.AsArray().Count)
            {
                errors.Add($"species {id}: duplicate months");
            }
        }

        // Herd zones: unique ids, bbox, validity and the ≥ one 5×5 km cell rule (D-10 / T-402).
        var zones = JsonOut.ReadFile(Path.Combine(Repo.Data, "herd-zones.geojson"))["features"]!.AsArray();
        UniqueIds("data/herd-zones.geojson", zones.Select(z => z!["properties"]!["id"]!.GetValue<string>()), errors);
        foreach (var z in zones)
        {
            var id = z!["properties"]!["id"]!.GetValue<string>();
            InBbox($"herd zone {id}", z["geometry"]!["coordinates"], errors);
            var projected = ToGeometry(z["geometry"]!, project: true);
            if (!projected.IsValid)
            {
                errors.Add($"herd zone {id}: geometry is invalid");
                continue;
            }

            if (projected.Area < CellM * CellM)
            {
                errors.Add(string.Create(CultureInfo.InvariantCulture, $"herd zone {id}: area {projected.Area / 1e6:0.0} km² < 25 km²"));
            }

            if (!ContainsCell(projected))
            {
                errors.Add($"herd zone {id}: does not contain a 5 km × 5 km square");
            }
        }

        // Fixtures: every listed GPX exists, has one track segment of ≥ 2 points inside Greece and no <ele>.
        XNamespace gpx = "http://www.topografix.com/GPX/1/1";
        var routes = JsonOut.ReadFile(Path.Combine(Repo.FixturesGpx, "expected.json"))["routes"]!.AsArray();
        UniqueIds("fixtures/gpx/expected.json", routes.Select(r => r!["file"]!.GetValue<string>()), errors);
        foreach (var r in routes)
        {
            var file = r!["file"]!.GetValue<string>();
            var path = Path.Combine(Repo.FixturesGpx, file);
            if (!File.Exists(path))
            {
                errors.Add($"fixtures: {file} missing");
                continue;
            }

            var x = XDocument.Load(path);
            var segs = x.Descendants(gpx + "trkseg").ToList();
            var pts = x.Descendants(gpx + "trkpt").ToList();
            if (x.Descendants(gpx + "trk").Count() != 1 || segs.Count != 1 || pts.Count < 2 || x.Descendants(gpx + "ele").Any())
            {
                errors.Add($"fixtures: {file} must have exactly one trk/trkseg with ≥ 2 points and no <ele>");
            }

            if (pts.Any(p => !Geo.InGreece(
                    double.Parse(p.Attribute("lon")!.Value, CultureInfo.InvariantCulture),
                    double.Parse(p.Attribute("lat")!.Value, CultureInfo.InvariantCulture))))
            {
                errors.Add($"fixtures: {file} has points outside the Greece bbox");
            }
        }
    }

    private static bool Ordered(JsonNode triple)
    {
        var a = triple.AsArray().Select(v => v!.GetValue<double>()).ToArray();
        return a[0] <= a[1] && a[1] <= a[2];
    }

    private static void MinCount(string what, int actual, int min, List<string> errors)
    {
        if (actual < min)
        {
            errors.Add($"{what}: {actual} < required {min}");
        }
    }

    private static void UniqueIds(string file, IEnumerable<string> ids, List<string> errors)
    {
        foreach (var dup in ids.GroupBy(i => i, StringComparer.Ordinal).Where(g => g.Count() > 1))
        {
            errors.Add($"{file}: duplicate id '{dup.Key}'");
        }
    }

    private static void InBbox(string what, JsonNode? coords, List<string> errors)
    {
        if (coords is not JsonArray arr)
        {
            return;
        }

        if (arr.Count >= 2 && arr[0] is JsonValue && arr[1] is JsonValue)
        {
            if (!Geo.InGreece(arr[0]!.GetValue<double>(), arr[1]!.GetValue<double>()))
            {
                errors.Add($"{what}: coordinate [{arr[0]}, {arr[1]}] outside the Greece bbox");
            }

            return;
        }

        foreach (var child in arr)
        {
            InBbox(what, child, errors);
        }
    }

    private static Geometry ToGeometry(JsonNode geometry, bool project)
    {
        Coordinate Pt(JsonNode p)
        {
            var lon = p[0]!.GetValue<double>();
            var lat = p[1]!.GetValue<double>();
            if (!project)
            {
                return new Coordinate(lon, lat);
            }

            var (x, y) = Geo.ToGrid(lon, lat);
            return new Coordinate(x, y);
        }

        Polygon Poly(JsonArray rings)
        {
            var shells = rings.Select(r => Factory.CreateLinearRing(r!.AsArray().Select(p => Pt(p!)).ToArray())).ToArray();
            return Factory.CreatePolygon(shells[0], shells[1..]);
        }

        var coords = geometry["coordinates"]!.AsArray();
        return geometry["type"]!.GetValue<string>() switch
        {
            "Polygon" => Poly(coords),
            "MultiPolygon" => Factory.CreateMultiPolygon(coords.Select(p => Poly(p!.AsArray())).ToArray()),
            var t => throw new InvalidDataException($"unsupported geometry type {t}"),
        };
    }

    private static bool ContainsCell(Geometry projected)
    {
        var prepared = PreparedGeometryFactory.Prepare(projected);
        var env = projected.EnvelopeInternal;
        for (var x = env.MinX; x + CellM <= env.MaxX; x += 250)
        {
            for (var y = env.MinY; y + CellM <= env.MaxY; y += 250)
            {
                var square = Factory.ToGeometry(new Envelope(x, x + CellM, y, y + CellM));
                if (prepared.Contains(square))
                {
                    return true;
                }
            }
        }

        return false;
    }
}
