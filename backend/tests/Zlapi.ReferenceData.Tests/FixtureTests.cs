using System.Text.Json;
using System.Xml.Linq;
using Zlapi.Domain.Geo;
using Zlapi.Domain.Routes;

namespace Zlapi.ReferenceData.Tests;

/// <summary>T-106: reference routes are well-formed; time models bracket the reference time once H3 supplies it.</summary>
public sealed class FixtureTests
{
    public static TheoryData<string> Routes
    {
        get
        {
            var d = new TheoryData<string>();
            using var doc = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(RepoData.FixturesDir, "expected.json")));
            foreach (var r in doc.RootElement.GetProperty("routes").EnumerateArray())
            {
                d.Add(r.GetProperty("file").GetString()!);
            }

            return d;
        }
    }

    [Fact]
    public void TenFixtures() => Routes.Count.ShouldBe(10);

    [Theory]
    [MemberData(nameof(Routes))]
    public void Gpx_PreparesInsideGreece_DistanceMatchesExpected(string file)
    {
        var expected = Expected(file);
        var (prepared, error) = RoutePreparation.Prepare(ReadGpx(file));

        error.ShouldBe(RouteError.None);
        prepared!.DistanceKm.ShouldBe(expected.GetProperty("distanceKm").GetDouble(), expected.GetProperty("distanceKm").GetDouble() * 0.03);
    }

    /// <summary>
    /// When <c>referenceTimeMin</c> is set (H3), the model range must contain it ± 15 %. Offline, the range is
    /// bracketed with Naismith from the expected distance/ascent and Tobler on the GPX geometry (flat), so this
    /// is a coarse guard; the full DEM-based check runs against recorded elevations in the BFF snapshot test.
    /// </summary>
    [Theory]
    [MemberData(nameof(Routes))]
    public void ReferenceTime_WithinModelRange(string file)
    {
        var expected = Expected(file);
        if (expected.GetProperty("referenceTimeMin").ValueKind == JsonValueKind.Null)
        {
            Assert.Skip("referenceTimeMin is null until human gate H3.");
        }

        var reference = expected.GetProperty("referenceTimeMin").GetDouble();
        var naismith = TimeModels.NaismithMin(expected.GetProperty("distanceKm").GetDouble(), expected.GetProperty("ascentM").GetDouble());
        var low = naismith * 0.85;
        var high = naismith * 1.15;
        (reference >= low * 0.85 && reference <= high * 1.15).ShouldBeTrue($"{file}: reference {reference} outside [{low}, {high}] ±15 %");
    }

    private static JsonElement Expected(string file)
    {
        using var doc = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(RepoData.FixturesDir, "expected.json")));
        return doc.RootElement.GetProperty("routes").EnumerateArray().Single(r => r.GetProperty("file").GetString() == file).Clone();
    }

    internal static List<GeoPoint> ReadGpx(string file)
    {
        var doc = XDocument.Load(Path.Combine(RepoData.FixturesDir, file));
        return doc.Descendants().Where(e => e.Name.LocalName is "trkpt" or "rtept")
            .Select(e => new GeoPoint(
                double.Parse(e.Attribute("lat")!.Value, System.Globalization.CultureInfo.InvariantCulture),
                double.Parse(e.Attribute("lon")!.Value, System.Globalization.CultureInfo.InvariantCulture)))
            .ToList();
    }
}
