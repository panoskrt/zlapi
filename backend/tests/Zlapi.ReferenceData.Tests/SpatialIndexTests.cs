using System.Diagnostics;
using Zlapi.Domain.Geo;

namespace Zlapi.ReferenceData.Tests;

public sealed class SpatialIndexTests
{
    private static readonly PointKind[] Kinds = [PointKind.Refuge, PointKind.Water, PointKind.Helipad, PointKind.Roadhead];

    /// <summary>T-303: nearest-of-each-kind matches brute force for 1,000 random points.</summary>
    [Fact]
    public void Nearest_MatchesBruteForce_For1000RandomPoints()
    {
        var store = RepoData.Store;
        var rng = new Random(303);
        for (var i = 0; i < 1000; i++)
        {
            var p = new GeoPoint(35.0 + (rng.NextDouble() * 6.5), 20.0 + (rng.NextDouble() * 6.5));
            foreach (var kind in Kinds)
            {
                store.Nearest(kind, p)?.Id.ShouldBe(store.NearestBruteForce(kind, p)?.Id, $"{kind} at {p}");
            }
        }
    }

    /// <summary>T-303: p95 &lt; 20 ms in-process for 1,000 lookups (all four kinds + coordinate formats).</summary>
    [Fact]
    public void Nearest_P95Under20Ms()
    {
        if (Environment.GetEnvironmentVariable("CI") is not null)
        {
            Assert.Skip("Timing benchmark skipped on shared CI runners.");
        }

        var store = RepoData.Store;
        var rng = new Random(20);
        var times = new List<double>();
        for (var i = 0; i < 1000; i++)
        {
            var p = new GeoPoint(35.0 + (rng.NextDouble() * 6.5), 20.0 + (rng.NextDouble() * 6.5));
            var sw = Stopwatch.StartNew();
            foreach (var kind in Kinds)
            {
                _ = store.Nearest(kind, p);
            }

            _ = CoordinateFormats.Format(p);
            times.Add(sw.Elapsed.TotalMilliseconds);
        }

        times.Sort();
        times[(int)(times.Count * 0.95)].ShouldBeLessThan(20);
    }

    [Theory]
    [InlineData("Μύτικας", "olympus-mytikas")]
    [InlineData("mytikas", "olympus-mytikas")]
    [InlineData("smolikas", "smolikas")]
    public void Search_FindsFeaturedSummits(string q, string id) =>
        RepoData.Store.SearchSummits(q, null, null).Select(s => s.Id).ShouldContain(id);

    [Fact]
    public void TextSearch_Normalizes()
    {
        TextSearch.Normalize("Μύτικας").ShouldBe("μυτικασ");
        TextSearch.Transliterate(TextSearch.Normalize("Μύτικας")).ShouldBe("mytikas");
        TextSearch.MatchRank(TextSearch.Keys("Μύτικας", "Mytikas"), "ΜΥΤΙΚΑΣ").ShouldBe(0);
        TextSearch.MatchRank(TextSearch.Keys("Profitis Ilias"), "ilias").ShouldBe(2);
        TextSearch.MatchRank(TextSearch.Keys("Mytikas"), "xyz").ShouldBeNull();
    }
}
