using System.Net;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.IntegrationTests.Infrastructure;
using static Zlapi.Bff.IntegrationTests.Infrastructure.Api;

namespace Zlapi.Bff.IntegrationTests;

/// <summary><c>GET /api/summits/{id}/routes</c>. Test data: Mytikas has one start in reach (Prionia trailhead, ~6.7 km E).</summary>
public sealed class SuggestedRoutesEndpointTests : IDisposable
{
    private readonly UpstreamStubs _stubs = new();

    public void Dispose() => _stubs.Dispose();

    [Fact]
    public async Task Ok_RoutesFromNearbyRoadhead_ToSummit()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U("/api/summits/olympus-mytikas/routes"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        var list = await res.ReadStrict<SuggestedRouteList>();
        list.Summit.Id.ShouldBe("olympus-mytikas");
        var r = list.Items.ShouldHaveSingleItem(); // Litochoro is beyond 10 km
        r.Start.Id.ShouldBe("roadhead-n30");
        r.Start.Source.ShouldBe(RoadheadSource.Trailhead);
        r.ApproachBearingDeg.ShouldBeInRange(75, 90); // Prionia lies east of the summit
        r.Analysis.DistanceKm.ShouldBeGreaterThan(0);
        r.Analysis.Time.RangeMin.Count.ShouldBe(2);
        list.Meta.Sources.Select(s => s.Name).ShouldContain("openrouteservice");
        list.Meta.Warnings.ShouldBeEmpty();
        list.Meta.Provisional.ShouldBeTrue();

        var ors = _stubs.Server.LogEntries.Single(e => e.RequestMessage?.Path == UpstreamStubs.OrsPath).RequestMessage!;
        ors.Body!.ShouldContain("[22.4369,40.0919],[22.35861,40.08571]"); // start → summit, GeoJSON order
    }

    [Fact]
    public async Task SecondCall_IsServedFromCache()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        (await c.GetAsync(U("/api/summits/olympus-mytikas/routes"), Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await c.GetAsync(U("/api/summits/olympus-mytikas/routes"), Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);

        _stubs.Count(UpstreamStubs.OrsPath).ShouldBe(1);
    }

    [Fact]
    public async Task UnknownSummit_Returns404Problem()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U("/api/summits/nowhere/routes"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await res.ProblemCode()).ShouldBe("not_found");
    }

    [Fact]
    public async Task NoRoadheadInReach_ReturnsEmptyWithWarning()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var list = await (await c.GetAsync(U("/api/summits/smolikas/routes"), Ct)).ReadStrict<SuggestedRouteList>();

        list.Items.ShouldBeEmpty();
        list.Meta.Warnings.ShouldBe(["routes.no_roadhead"]);
        _stubs.Count(UpstreamStubs.OrsPath).ShouldBe(0);
    }

    [Fact]
    public async Task OrsFindsNoPath_ReturnsEmptyWithWarning()
    {
        _stubs.Respond(UpstreamStubs.OrsPath, 404, """{"error":{"code":2010,"message":"Could not find routable point within a radius of 1000.0 meters of specified coordinate 1: 22.35861 40.08571."}}""");
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var list = await (await c.GetAsync(U("/api/summits/olympus-mytikas/routes"), Ct)).ReadStrict<SuggestedRouteList>();

        list.Items.ShouldBeEmpty();
        list.Meta.Warnings.ShouldBe(["routes.none_found"]);
    }

    [Fact]
    public async Task Elevation5xx_FallsBackToMetNorway_MarkedRough()
    {
        _stubs.Fail(UpstreamStubs.ElevationPath, 503);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var list = await (await c.GetAsync(U("/api/summits/olympus-mytikas/routes"), Ct)).ReadStrict<SuggestedRouteList>();

        list.Items.ShouldHaveSingleItem().Analysis.Meta.Warnings.ShouldBe(["elevation.reduced_detail"]);
        list.Meta.Warnings.ShouldBe(["elevation.reduced_detail"]);
        list.Meta.Sources.Select(s => s.Name).ShouldContain("MET Norway");
    }

    [Theory]
    [InlineData(UpstreamStubs.OrsPath)]
    [InlineData(UpstreamStubs.ElevationPath)]
    public async Task Upstream5xx_DegradesTo200WithWarning(string path)
    {
        _stubs.Fail(path, 503);
        _stubs.Fail(UpstreamStubs.MetNorwayCompactPath, 503);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U("/api/summits/olympus-mytikas/routes"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        var list = await res.ReadStrict<SuggestedRouteList>();
        list.Items.ShouldBeEmpty();
        list.Meta.Warnings.ShouldBe(["routes.unavailable"]);
    }

    [Fact]
    public async Task UpstreamTimeout_DegradesTo200WithWarning()
    {
        _stubs.Stall(UpstreamStubs.OrsPath, UpstreamStubs.LongerThanAnyTimeout);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var list = await (await c.GetAsync(U("/api/summits/olympus-mytikas/routes"), Ct)).ReadStrict<SuggestedRouteList>();

        list.Items.ShouldBeEmpty();
        list.Meta.Warnings.ShouldBe(["routes.unavailable"]);
    }
}
