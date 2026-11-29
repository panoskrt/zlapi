using System.Text.Json;
using Zlapi.ReferenceData;

namespace Zlapi.ReferenceData.Tests;

/// <summary>Locates the repository's /data and /fixtures folders and loads them once.</summary>
public static class RepoData
{
    private static readonly Lazy<ReferenceDataStore> LazyStore = new(() => ReferenceDataLoader.Load(DataDir));

    public static string Root { get; } = FindRoot();

    public static string DataDir => Path.Combine(Root, "data");

    public static string FixturesDir => Path.Combine(Root, "fixtures", "gpx");

    public static ReferenceDataStore Store => LazyStore.Value;

    /// <summary>Data file → schema file (data/schemas/&lt;kind&gt;.schema.json).</summary>
    public static IEnumerable<(string File, string Schema)> FilesWithSchemas()
    {
        foreach (var kind in new[] { "summits", "refuges", "springs", "helipads", "roadheads", "herd-zones" })
        {
            yield return ($"{kind}.geojson", $"{kind}.schema.json");
        }

        foreach (var kind in new[] { "species", "scoring", "grades", "manifest" })
        {
            yield return ($"{kind}.json", $"{kind}.schema.json");
        }

        foreach (var f in Directory.EnumerateFiles(Path.Combine(DataDir, "climatology"), "*.json").Order(StringComparer.Ordinal))
        {
            yield return (Path.Combine("climatology", Path.GetFileName(f)), "climatology.schema.json");
        }

        yield return (Path.Combine("..", "fixtures", "gpx", "expected.json"), "fixtures-expected.schema.json");
    }

    public static JsonDocument Json(string relativeToData) => JsonDocument.Parse(File.ReadAllBytes(Path.Combine(DataDir, relativeToData)));

    private static string FindRoot()
    {
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null; d = d.Parent)
        {
            if (File.Exists(Path.Combine(d.FullName, "PLAN.md")) && Directory.Exists(Path.Combine(d.FullName, "data")))
            {
                return d.FullName;
            }
        }

        throw new DirectoryNotFoundException("Repository root (PLAN.md + data/) not found above the test output folder.");
    }
}
