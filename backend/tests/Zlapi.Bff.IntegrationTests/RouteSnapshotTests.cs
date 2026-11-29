using System.Globalization;
using System.Net.Http.Json;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Xml.Linq;
using Zlapi.Bff.IntegrationTests.Infrastructure;
using Zlapi.Domain.Geo;
using static Zlapi.Bff.IntegrationTests.Infrastructure.Api;

namespace Zlapi.Bff.IntegrationTests;

/// <summary>
/// T-103: the analysis of the Olympus Prionia–Mytikas fixture matches its committed snapshot (synthetic, deterministic DEM).
/// To accept an intended change, delete the snapshot file and rerun: the test writes a new one and fails once.
/// </summary>
public sealed class RouteSnapshotTests : IDisposable
{
    private static readonly JsonSerializerOptions Pretty = new() { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    private readonly UpstreamStubs _stubs = new();

    public void Dispose() => _stubs.Dispose();

    [Fact]
    public async Task OlympusPrioniaMytikas_MatchesSnapshot()
    {
        var gpx = XDocument.Load(Path.Combine(AppContext.BaseDirectory, "Fixtures", "olympus-prionia-mytikas.gpx"));
        var points = gpx.Descendants().Where(e => e.Name.LocalName == "trkpt")
            .Select(e => new GeoPoint(
                double.Parse(e.Attribute("lat")!.Value, CultureInfo.InvariantCulture),
                double.Parse(e.Attribute("lon")!.Value, CultureInfo.InvariantCulture)))
            .ToList();
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { polyline = Polyline.Encode(points) }, Ct);
        var node = JsonNode.Parse(await res.Content.ReadAsStringAsync(Ct))!;
        node["meta"]!["dataUpdatedAt"] = "<scrubbed>";
        var actual = node.ToJsonString(Pretty).ReplaceLineEndings("\n") + "\n";

        var path = SnapshotPath();
        if (!File.Exists(path))
        {
            await File.WriteAllTextAsync(path, actual, Ct);
            Assert.Fail($"Snapshot created at {path}; review and commit it, then rerun.");
        }

        actual.ShouldBe((await File.ReadAllTextAsync(path, Ct)).ReplaceLineEndings("\n"));
    }

    private static string SnapshotPath([CallerFilePath] string here = "") =>
        Path.Combine(Path.GetDirectoryName(here)!, "TestData", "snapshots", "olympus-prionia-mytikas.analysis.json");
}
