using System.Text.Json;
using Json.Schema;
using Zlapi.Domain.Geo;

namespace Zlapi.ReferenceData.Tests;

/// <summary>§5.4: every /data file validates against its schema; ids are unique; coordinates are inside Greece.</summary>
public sealed class DataFileTests
{
    // One instance per schema: JsonSchema.Net registers each $id globally and refuses to load the same one twice,
    // which several files sharing a schema (data/climatology/*.json) would otherwise trigger.
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, JsonSchema> Schemas = new(StringComparer.Ordinal);

    public static TheoryData<string, string> Files
    {
        get
        {
            var d = new TheoryData<string, string>();
            foreach (var (file, schema) in RepoData.FilesWithSchemas())
            {
                d.Add(file, schema);
            }

            return d;
        }
    }

    [Theory]
    [MemberData(nameof(Files))]
    public void ValidatesAgainstSchema(string file, string schema)
    {
        var s = Schemas.GetOrAdd(schema, name => JsonSchema.FromText(File.ReadAllText(Path.Combine(RepoData.DataDir, "schemas", name))));
        using var instance = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(RepoData.DataDir, file)));

        var result = s.Evaluate(instance.RootElement, new EvaluationOptions { OutputFormat = OutputFormat.List });

        result.IsValid.ShouldBeTrue(string.Join("; ", (result.Details ?? []).Where(d => d.Errors is not null)
            .SelectMany(d => d.Errors!.Select(e => $"{d.InstanceLocation}: {e.Value}")).Take(10)));
    }

    [Theory]
    [InlineData("summits.geojson")]
    [InlineData("refuges.geojson")]
    [InlineData("springs.geojson")]
    [InlineData("helipads.geojson")]
    [InlineData("roadheads.geojson")]
    [InlineData("herd-zones.geojson")]
    public void IdsUnique_CoordinatesInGreece(string file)
    {
        using var doc = RepoData.Json(file);
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var f in doc.RootElement.GetProperty("features").EnumerateArray())
        {
            ids.Add(f.GetProperty("properties").GetProperty("id").GetString()!).ShouldBeTrue($"duplicate id in {file}");
            foreach (var (lon, lat) in Coordinates(f.GetProperty("geometry").GetProperty("coordinates")))
            {
                GreeceBounds.Contains(new GeoPoint(lat, lon)).ShouldBeTrue($"{file}: [{lon}, {lat}] outside Greece");
            }
        }

        ids.Count.ShouldBeGreaterThan(0);
    }

    [Fact]
    public void SpeciesIdsUnique_GuidanceBilingual()
    {
        using var doc = RepoData.Json("species.json");
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var s in doc.RootElement.GetProperty("species").EnumerateArray())
        {
            ids.Add(s.GetProperty("id").GetString()!).ShouldBeTrue();
            foreach (var g in s.GetProperty("guidance").EnumerateArray())
            {
                g.GetProperty("el").GetString().ShouldNotBeNullOrWhiteSpace();
                g.GetProperty("en").GetString().ShouldNotBeNullOrWhiteSpace();
            }
        }

        ids.Count.ShouldBeGreaterThanOrEqualTo(13);
    }

    [Fact]
    public void Loader_LoadsEverything_AndMeetsVolumeCriteria()
    {
        var store = RepoData.Store;

        store.Summits.Count.ShouldBeGreaterThanOrEqualTo(500);
        store.Points.Count(p => p.Kind == PointKind.Refuge).ShouldBeGreaterThanOrEqualTo(50);
        store.Points.Count(p => p.Kind == PointKind.Roadhead).ShouldBeGreaterThanOrEqualTo(1000);
        store.Summits.Count(s => s.Featured).ShouldBeGreaterThanOrEqualTo(40);
        store.FindSummit("olympus-mytikas")!.AltM.ShouldBeInRange(2900, 2920);
        store.Scoring.GoThreshold.ShouldBe(70);
        store.Grades.ShouldNotBeEmpty();
        store.DefaultHerdGuidance.Count.ShouldBe(3);
    }

    [Fact]
    public void ClimatologyFiles_AreCompleteAndBelongToFeaturedSummits()
    {
        var featured = RepoData.Store.Summits.Where(s => s.Featured).Select(s => s.Id).ToHashSet(StringComparer.Ordinal);
        foreach (var file in Directory.EnumerateFiles(Path.Combine(RepoData.DataDir, "climatology"), "*.json"))
        {
            var id = Path.GetFileNameWithoutExtension(file);
            featured.ShouldContain(id, $"climatology/{id}.json is not a featured summit");
            RepoData.Store.FindClimatology(id)!.Days.Count.ShouldBe(366);
        }
    }

    /// <summary>T-202: one climatology file per featured summit. Built from the Open-Meteo archive (quota-bound).</summary>
    [Fact]
    public void EveryFeaturedSummit_HasClimatology()
    {
        var missing = RepoData.Store.Summits.Where(s => s.Featured && RepoData.Store.FindClimatology(s.Id) is null).Select(s => s.Id).ToList();
        if (missing.Count > 0)
        {
            Assert.Skip($"{missing.Count} climatology files pending the Open-Meteo archive quota (resume: dotnet run --project backend/tools/Zlapi.DataGen -- all).");
        }
    }

    [Theory]
    [InlineData("summits.geojson")]
    [InlineData("refuges.geojson")]
    [InlineData("helipads.geojson")]
    public void PointsOutsideTheDemBacklog_HaveAltitude(string file)
    {
        using var doc = RepoData.Json(file);
        foreach (var f in doc.RootElement.GetProperty("features").EnumerateArray())
        {
            f.GetProperty("properties").GetProperty("altM").ValueKind.ShouldBe(JsonValueKind.Number);
        }
    }

    /// <summary>T-402 / D-10: no herd-zone polygon is smaller than one 5 km cell.</summary>
    [Fact]
    public void HerdZones_AtLeastOne5KmCell()
    {
        foreach (var z in RepoData.Store.HerdZones)
        {
            var env = z.Area.EnvelopeInternal;
            var sw = Projections.ToGrid(new GeoPoint(env.MinY, env.MinX));
            var ne = Projections.ToGrid(new GeoPoint(env.MaxY, env.MaxX));
            (ne.X - sw.X).ShouldBeGreaterThanOrEqualTo(5000, $"{z.Id} narrower than 5 km");
            (ne.Y - sw.Y).ShouldBeGreaterThanOrEqualTo(5000, $"{z.Id} shorter than 5 km");

            // Approximate area in km² from the polygon in degrees at the zone's latitude.
            var lat = (env.MinY + env.MaxY) / 2;
            var km2 = z.Area.Area * 111.32 * 111.32 * Math.Cos(lat * Math.PI / 180);
            km2.ShouldBeGreaterThanOrEqualTo(25, $"{z.Id} smaller than 25 km²");
        }
    }

    private static IEnumerable<(double Lon, double Lat)> Coordinates(JsonElement c)
    {
        if (c.ValueKind == JsonValueKind.Array && c.GetArrayLength() >= 2 && c[0].ValueKind == JsonValueKind.Number)
        {
            yield return (c[0].GetDouble(), c[1].GetDouble());
            yield break;
        }

        foreach (var inner in c.EnumerateArray())
        {
            foreach (var p in Coordinates(inner))
            {
                yield return p;
            }
        }
    }
}
