using System.Globalization;
using System.Text.Json;
using NetTopologySuite.Geometries;
using Zlapi.Domain.Routes;
using Zlapi.Domain.Weather;

namespace Zlapi.ReferenceData;

/// <summary>Reads the versioned files in <c>/data</c> (formats: data/schemas). Read-only, startup only (D-04).</summary>
public static class ReferenceDataLoader
{
    private static readonly GeometryFactory Factory = new(new PrecisionModel(), 4326);

    public static ReferenceDataStore Load(string dataPath)
    {
        if (!Directory.Exists(dataPath))
        {
            throw new DirectoryNotFoundException($"Reference data directory '{Path.GetFullPath(dataPath)}' not found.");
        }

        string P(string name) => Path.Combine(dataPath, name);

        var summits = Features(P("summits.geojson")).Select(f => new Summit(
            Str(f.Props, "id"),
            TextOf(f.Props.GetProperty("names")),
            f.Props.GetProperty("altM").GetInt32(),
            f.Props.TryGetProperty("demAltM", out var dem) && dem.ValueKind == JsonValueKind.Number ? dem.GetInt32() : null,
            f.Lat,
            f.Lon,
            f.Props.TryGetProperty("region", out var region) && region.ValueKind == JsonValueKind.Object ? TextOf(region) : new Text("", ""),
            f.Props.TryGetProperty("featured", out var feat) && feat.ValueKind == JsonValueKind.True)).ToList();

        var points = new List<RefPoint>();
        points.AddRange(Points(P("refuges.geojson"), PointKind.Refuge));
        points.AddRange(Points(P("springs.geojson"), PointKind.Water));
        points.AddRange(Points(P("helipads.geojson"), PointKind.Helipad));
        points.AddRange(Points(P("roadheads.geojson"), PointKind.Roadhead));

        var (species, speciesProvisional) = LoadSpecies(P("species.json"));
        var (zones, defaultGuidance) = LoadHerdZones(P("herd-zones.geojson"));
        var scoring = LoadScoring(P("scoring.json"));
        var grades = LoadGrades(P("grades.json"));
        var climatology = LoadClimatology(Path.Combine(dataPath, "climatology"));
        var manifest = LoadManifest(P("manifest.json"));

        return new ReferenceDataStore(summits, points, species, speciesProvisional, zones, defaultGuidance, scoring, grades, climatology, manifest);
    }

    internal static ScoringRules LoadScoring(string path)
    {
        using var doc = Parse(path);
        var r = doc.RootElement;
        var pen = r.GetProperty("penalties");
        PenaltyPair Pair(string name, string cautionKey, string badKey)
        {
            var e = pen.GetProperty(name);
            return new PenaltyPair(e.GetProperty(cautionKey).GetDouble(), e.GetProperty("caution").GetInt32(), e.GetProperty(badKey).GetDouble(), e.GetProperty("bad").GetInt32());
        }

        var fl = pen.GetProperty("freezing_level");
        var fire = pen.GetProperty("fire");
        var hs = r.GetProperty("hardStops");
        var storm = r.GetProperty("storm");
        var sw = r.GetProperty("summitWind");
        var tm = r.GetProperty("timeModel");
        return new ScoringRules(
            r.GetProperty("verdict").GetProperty("go").GetInt32(),
            r.GetProperty("verdict").GetProperty("caution").GetInt32(),
            fl.GetProperty("cautionWithinM").GetDouble(),
            fl.GetProperty("caution").GetInt32(),
            fl.GetProperty("bad").GetInt32(),
            Pair("wind_chill", "cautionBelowC", "badBelowC"),
            Pair("gusts", "cautionAboveKmh", "badAboveKmh"),
            Pair("storm", "cautionAbovePct", "badAbovePct"),
            new FirePenalties(fire.GetProperty("high").GetInt32(), fire.GetProperty("very_high").GetInt32(), fire.GetProperty("extreme").GetInt32()),
            Pair("visibility", "cautionBelowM", "badBelowM"),
            Pair("precip", "cautionAboveMmh", "badAboveMmh"),
            new HardStops(hs.GetProperty("stormAbovePct").GetDouble(), hs.GetProperty("gustsAboveKmh").GetDouble(), ParseFireLevel(Str(hs, "fireLevel"))),
            new StormRules(
                storm.GetProperty("thunderCodes").EnumerateArray().Select(e => e.GetInt32()).ToList(),
                storm.GetProperty("capeHigh").GetDouble(),
                storm.GetProperty("capeHighPct").GetDouble(),
                storm.GetProperty("capeMid").GetDouble(),
                storm.GetProperty("capeMidPct").GetDouble()),
            sw.GetProperty("pressureLevelsFromAltM").GetDouble(),
            sw.GetProperty("gustFactor").GetDouble(),
            r.GetProperty("headlines").EnumerateArray().Select(h => new HeadlineRule(Str(h, "code"), Str(h, "when"))).ToList(),
            tm.GetProperty("a").GetDouble(),
            tm.GetProperty("b").GetDouble());
    }

    internal static IReadOnlyList<GradeRule> LoadGrades(string path)
    {
        using var doc = Parse(path);
        return doc.RootElement.GetProperty("rows").EnumerateArray().Select(r => new GradeRule(
            Str(r, "code"),
            r.GetProperty("minMaxGrade100").GetDouble(),
            r.TryGetProperty("minMaxAltM", out var a) ? a.GetInt32() : null)).ToList();
    }

    public static FireDangerLevel ParseFireLevel(string s) => s switch
    {
        "very_low" => FireDangerLevel.VeryLow,
        "low" => FireDangerLevel.Low,
        "moderate" => FireDangerLevel.Moderate,
        "high" => FireDangerLevel.High,
        "very_high" => FireDangerLevel.VeryHigh,
        "extreme" => FireDangerLevel.Extreme,
        _ => FireDangerLevel.Unavailable,
    };

    private static (List<Species> Species, bool Provisional) LoadSpecies(string path)
    {
        using var doc = Parse(path);
        var root = doc.RootElement;
        var list = root.GetProperty("species").EnumerateArray().Select(s =>
        {
            var band = s.GetProperty("altBandM").EnumerateArray().Select(e => e.GetInt32()).ToArray();
            return new Species(
                Str(s, "id"),
                Str(s, "scientificName"),
                TextOf(s.GetProperty("names")),
                s.TryGetProperty("gbifTaxonKey", out var k) && k.ValueKind == JsonValueKind.Number ? k.GetInt64() : null,
                GeometryOf(s.GetProperty("regions")),
                band[0],
                band[1],
                s.GetProperty("months").EnumerateArray().Select(e => e.GetInt32()).ToHashSet(),
                s.GetProperty("baseLikelihood").GetDouble(),
                Str(s, "risk"),
                s.GetProperty("guidance").EnumerateArray().Select(TextOf).ToList(),
                s.GetProperty("protection").EnumerateArray().Select(e => e.GetString() ?? "").ToList());
        }).ToList();
        return (list, root.TryGetProperty("provisional", out var p) && p.ValueKind == JsonValueKind.True);
    }

    private static (List<HerdZoneData> Zones, List<Text> DefaultGuidance) LoadHerdZones(string path)
    {
        using var doc = Parse(path);
        var root = doc.RootElement;
        var zones = root.GetProperty("features").EnumerateArray().Select(f =>
        {
            var p = f.GetProperty("properties");
            var season = p.GetProperty("season");
            return new HerdZoneData(
                Str(p, "id"),
                TextOf(p.GetProperty("names")),
                GeometryOf(f.GetProperty("geometry")),
                Str(p, "risk"),
                season.GetProperty("fromMonth").GetInt32(),
                season.GetProperty("toMonth").GetInt32(),
                Str(p, "confidence"),
                p.GetProperty("guidance").EnumerateArray().Select(TextOf).ToList());
        }).ToList();
        var defaults = root.TryGetProperty("defaultGuidance", out var dg) ? dg.EnumerateArray().Select(TextOf).ToList() : [];
        return (zones, defaults);
    }

    private static Dictionary<string, Climatology> LoadClimatology(string dir)
    {
        var result = new Dictionary<string, Climatology>(StringComparer.Ordinal);
        if (!Directory.Exists(dir))
        {
            return result;
        }

        foreach (var file in Directory.EnumerateFiles(dir, "*.json"))
        {
            using var doc = Parse(file);
            var r = doc.RootElement;
            var days = new Dictionary<int, (double[], double[])>();
            foreach (var d in r.GetProperty("days").EnumerateArray())
            {
                days[d.GetProperty("doy").GetInt32()] = (
                    d.GetProperty("tempMaxC").EnumerateArray().Select(e => e.GetDouble()).ToArray(),
                    d.GetProperty("windMaxKmh").EnumerateArray().Select(e => e.GetDouble()).ToArray());
            }

            var id = Str(r, "summitId");
            result[id] = new Climatology(id, days);
        }

        return result;
    }

    private static Manifest LoadManifest(string path)
    {
        if (!File.Exists(path))
        {
            return new Manifest(DateTimeOffset.UnixEpoch, []);
        }

        using var doc = Parse(path);
        var r = doc.RootElement;
        return new Manifest(
            DateTimeOffset.Parse(Str(r, "dataUpdatedAt"), CultureInfo.InvariantCulture),
            r.TryGetProperty("sources", out var s)
                ? s.EnumerateArray().Select(e => new DataSource(Str(e, "name"), Str(e, "url"), Str(e, "licence"))).ToList()
                : []);
    }

    private static List<RefPoint> Points(string path, PointKind kind) =>
        Features(path).Select(f => new RefPoint(
            Str(f.Props, "id"),
            kind,
            TextOf(f.Props.GetProperty("names")),
            f.Lat,
            f.Lon,
            f.Props.TryGetProperty("altM", out var alt) && alt.ValueKind == JsonValueKind.Number ? alt.GetInt32() : null,
            f.Props.TryGetProperty("staffed", out var st) ? st.ValueKind switch { JsonValueKind.True => true, JsonValueKind.False => false, _ => null } : null,
            f.Props.TryGetProperty("source", out var src) ? src.GetString() : null)).ToList();

    private static List<(JsonElement Props, double Lat, double Lon)> Features(string path)
    {
        using var doc = Parse(path);
        return doc.RootElement.GetProperty("features").EnumerateArray().Select(f =>
        {
            var c = f.GetProperty("geometry").GetProperty("coordinates");
            return (f.GetProperty("properties").Clone(), c[1].GetDouble(), c[0].GetDouble());
        }).ToList();
    }

    private static Geometry GeometryOf(JsonElement g)
    {
        var type = Str(g, "type");
        var coords = g.GetProperty("coordinates");
        return type switch
        {
            "Polygon" => PolygonOf(coords),
            "MultiPolygon" => Factory.CreateMultiPolygon(coords.EnumerateArray().Select(PolygonOf).ToArray()),
            _ => throw new InvalidDataException($"Unsupported geometry type '{type}'."),
        };
    }

    private static Polygon PolygonOf(JsonElement rings)
    {
        var lr = rings.EnumerateArray().Select(r => Factory.CreateLinearRing(
            r.EnumerateArray().Select(c => new Coordinate(c[0].GetDouble(), c[1].GetDouble())).ToArray())).ToArray();
        return Factory.CreatePolygon(lr[0], lr.Skip(1).ToArray());
    }

    private static Text TextOf(JsonElement e) => new(Str(e, "el"), Str(e, "en"));

    private static string Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : "";

    private static JsonDocument Parse(string path)
    {
        if (!File.Exists(path))
        {
            throw new FileNotFoundException($"Reference data file '{path}' not found.", path);
        }

        return JsonDocument.Parse(File.ReadAllBytes(path));
    }
}
