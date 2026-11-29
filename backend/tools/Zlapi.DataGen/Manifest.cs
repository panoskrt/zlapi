using System.Text.Json.Nodes;
using Zlapi.DataGen.Infra;

namespace Zlapi.DataGen;

/// <summary><c>data/manifest.json</c>: OSM snapshot time, sources with licences, and per-file counts.</summary>
internal static class Manifest
{
    public static string PathName => Path.Combine(Repo.Data, "manifest.json");

    /// <summary>Rewrites the manifest. <paramref name="dataUpdatedAt"/> null keeps the previous OSM timestamp.</summary>
    public static void Update(string? dataUpdatedAt)
    {
        var previous = File.Exists(PathName) ? JsonOut.ReadFile(PathName)["dataUpdatedAt"]?.GetValue<string>() : null;
        var counts = new JsonObject();
        foreach (var (key, file) in new[]
                 {
                     ("summits", "summits.geojson"), ("refuges", "refuges.geojson"), ("springs", "springs.geojson"),
                     ("helipads", "helipads.geojson"), ("roadheads", "roadheads.geojson"), ("herdZones", "herd-zones.geojson"),
                 })
        {
            var path = Path.Combine(Repo.Data, file);
            counts[key] = File.Exists(path) ? JsonOut.ReadFile(path)["features"]!.AsArray().Count : 0;
        }

        var summitsPath = Path.Combine(Repo.Data, "summits.geojson");
        counts["featuredSummits"] = File.Exists(summitsPath)
            ? JsonOut.ReadFile(summitsPath)["features"]!.AsArray().Count(f => f!["properties"]!["featured"]!.GetValue<bool>())
            : 0;
        var speciesPath = Path.Combine(Repo.Data, "species.json");
        counts["species"] = File.Exists(speciesPath) ? JsonOut.ReadFile(speciesPath)["species"]!.AsArray().Count : 0;
        counts["climatology"] = Directory.Exists(Repo.Climatology) ? Directory.GetFiles(Repo.Climatology, "*.json").Length : 0;
        var expected = Path.Combine(Repo.FixturesGpx, "expected.json");
        counts["fixtureRoutes"] = File.Exists(expected) ? JsonOut.ReadFile(expected)["routes"]!.AsArray().Count : 0;

        var manifest = new JsonObject
        {
            ["dataUpdatedAt"] = dataUpdatedAt ?? previous ?? "1970-01-01T00:00:00Z",
            ["sources"] = new JsonArray(
                Source("OpenStreetMap contributors (via Overpass API)", "https://www.openstreetmap.org/copyright", "ODbL-1.0"),
                Source("Open-Meteo Elevation API (Copernicus DEM GLO-90)", "https://open-meteo.com/en/docs/elevation-api", "CC-BY-4.0"),
                Source("Open-Meteo Historical Weather API (ERA5 reanalysis)", "https://open-meteo.com/en/docs/historical-weather-api", "CC-BY-4.0"),
                Source("GBIF Backbone Taxonomy", "https://www.gbif.org/dataset/d7dddbf4-2cf0-4f39-9b2a-bb099caae36c", "CC-BY-4.0")),
            ["counts"] = counts,
        };
        JsonOut.WriteFile(PathName, manifest);
    }

    private static JsonObject Source(string name, string url, string licence) =>
        new() { ["name"] = name, ["url"] = url, ["licence"] = licence };
}
