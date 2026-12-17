using System.Net;
using System.Net.Http.Json;
using System.Text;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.IntegrationTests.Infrastructure;
using static Zlapi.Bff.IntegrationTests.Infrastructure.Api;

namespace Zlapi.Bff.IntegrationTests;

public sealed class RoutesEndpointTests : IDisposable
{
    private readonly UpstreamStubs _stubs = new();

    public void Dispose() => _stubs.Dispose();

    [Fact]
    public async Task Polyline_Ok_ReturnsFullAnalysis()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { polyline = PrioniaToMytikas() }, Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        var r = await res.ReadStrict<RouteAnalysis>();
        r.DistanceKm.ShouldBe(6.8, 0.2);
        r.InputPoints.ShouldBe(275);
        r.SimplifiedPoints.ShouldBe(2);
        r.AscentM.ShouldBeGreaterThan(1500);
        r.MaxAltM.ShouldBeGreaterThan(2800);
        r.Time.RangeMin.Count.ShouldBe(2);
        r.Time.RangeMin[0].ShouldBeLessThanOrEqualTo(r.Time.RangeMin[1]);
        r.Steepness.Sum(s => s.SharePct).ShouldBe(100, 0.5);
        r.RouteKey.Length.ShouldBe(64);
        r.Meta.Sources.Select(s => s.Name).ShouldContain("Open-Meteo");
        r.Meta.Provisional.ShouldBeTrue();
        _stubs.Count(UpstreamStubs.ElevationPath).ShouldBe(3); // 274 samples → batches of 100
    }

    [Fact]
    public async Task Polyline_SecondCall_IsServedFromCache()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();
        var body = new { polyline = PrioniaToMytikas() };

        (await c.PostAsJsonAsync(U("/api/routes/analyze"), body, Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await c.PostAsJsonAsync(U("/api/routes/analyze"), body, Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);

        _stubs.Count(UpstreamStubs.ElevationPath).ShouldBe(3);
    }

    [Fact]
    public async Task Waypoints_Ok_RoutesThroughOrs()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { from = new { lat = 40.0919, lon = 22.4369 }, to = new { lat = 40.0855, lon = 22.4133 } }, Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        var r = await res.ReadStrict<RouteAnalysis>();
        r.Meta.Sources.Select(s => s.Name).ShouldContain("openrouteservice");
        _stubs.Count(UpstreamStubs.OrsPath).ShouldBe(1);
        var ors = _stubs.Server.LogEntries.Single(e => e.RequestMessage?.Path == UpstreamStubs.OrsPath).RequestMessage!;
        ors.Headers!["Authorization"].ShouldContain("test-key");
        ors.Body!.ShouldContain("\"radiuses\":[1000,1000]"); // points off a path (a summit) still snap to one
    }

    [Theory]
    [InlineData(2010, "Could not find routable point within a radius of 1000.0 meters of specified coordinate 1: 22.41330 40.08550.", "The end point is more than 1,000 m from any path")]
    [InlineData(2009, "Route could not be found - Unable to find a route between points 1 (22.4 40.1) and 2 (22.4 40.0).", "found no path connecting the two points")]
    public async Task Waypoints_OrsFindsNoRoute_Returns422NoRoute_WithReason(int orsCode, string orsMessage, string expected)
    {
        _stubs.Respond(UpstreamStubs.OrsPath, 404, $$$"""{"error":{"code":{{{orsCode}}},"message":"{{{orsMessage}}}"}}""");
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { from = new { lat = 40.0919, lon = 22.4369 }, to = new { lat = 40.0855, lon = 22.4133 } }, Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.UnprocessableEntity);
        var problem = await res.Json();
        problem.GetProperty("code").GetString().ShouldBe("route.no_route");
        var detail = problem.GetProperty("detail").GetString()!;
        detail.ShouldContain(expected);
        detail.ShouldNotContain("22.4"); // coordinates are not echoed
    }

    [Fact]
    public async Task Waypoints_OrsRejectsKey_Returns503_WithStatusAndMessage()
    {
        _stubs.Respond(UpstreamStubs.OrsPath, 403, """{"error":"Access to this API has been disallowed"}""");
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { from = new { lat = 40.0919, lon = 22.4369 }, to = new { lat = 40.0855, lon = 22.4133 } }, Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        var problem = await res.Json();
        problem.GetProperty("code").GetString().ShouldBe("upstream.unavailable");
        problem.GetProperty("detail").GetString().ShouldBe("openrouteservice answered HTTP 403 Forbidden: Access to this API has been disallowed");
    }

    [Theory]
    [InlineData("{}", "request.invalid")]
    [InlineData("""{"polyline":"abc","from":{"lat":40,"lon":22},"to":{"lat":40.1,"lon":22}}""", "request.invalid")]
    [InlineData("""{"polyline":"\u0001\u0002"}""", "route.malformed")]
    public async Task InvalidBody_Returns400(string json, string code)
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsync(U("/api/routes/analyze"), new StringContent(json, Encoding.UTF8, "application/json"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await res.ProblemCode()).ShouldBe(code);
    }

    [Fact]
    public async Task TooLarge_Returns413()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();
        var huge = new string('?', 2_200_000);

        using var res = await c.PostAsync(U("/api/routes/analyze"), new StringContent($$"""{"polyline":"{{huge}}"}""", Encoding.UTF8, "application/json"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.RequestEntityTooLarge);
        (await res.ProblemCode()).ShouldBe("route.too_large");
    }

    [Fact]
    public async Task OutOfArea_Returns422()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();
        var poly = Domain.Geo.Polyline.Encode([new(40.0, 22.0), new(45.0, 22.0)]);

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { polyline = poly }, Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.UnprocessableEntity);
        (await res.ProblemCode()).ShouldBe("route.out_of_area");
    }

    [Fact]
    public async Task ElevationUpstream503_FallsBackToMetNorway_MarkedRough()
    {
        _stubs.Fail(UpstreamStubs.ElevationPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { polyline = PrioniaToMytikas() }, Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        var r = await res.ReadStrict<RouteAnalysis>();
        r.Meta.Warnings.ShouldBe(["elevation.reduced_detail"]);
        r.Meta.Sources.Select(s => s.Name).ShouldContain("MET Norway");
        r.Meta.Sources.Select(s => s.Name).ShouldNotContain("Open-Meteo");
        r.MaxAltM.ShouldBeGreaterThan(2500);
        r.AscentM.ShouldBeGreaterThan(1000);
        _stubs.Count(UpstreamStubs.MetNorwayCompactPath).ShouldBe(40); // 274 samples → 40 looked up, the rest interpolated

        // Not cached under the route: the next request asks Open-Meteo again; MET points come from the cache.
        (await c.PostAsJsonAsync(U("/api/routes/analyze"), new { polyline = PrioniaToMytikas() }, Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);
        _stubs.Count(UpstreamStubs.MetNorwayCompactPath).ShouldBe(40);
    }

    [Fact]
    public async Task ElevationAndMetNorway503_Returns503()
    {
        _stubs.Fail(UpstreamStubs.ElevationPath);
        _stubs.Fail(UpstreamStubs.MetNorwayCompactPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { polyline = PrioniaToMytikas() }, Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await res.ProblemCode()).ShouldBe("upstream.unavailable");
    }

    [Fact]
    public async Task Elevation429_FallsBackToMetNorway()
    {
        _stubs.RateLimit(UpstreamStubs.ElevationPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { polyline = PrioniaToMytikas() }, Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await res.ReadStrict<RouteAnalysis>()).Meta.Warnings.ShouldBe(["elevation.reduced_detail"]);
    }

    [Fact]
    public async Task Elevation429_AndMetNorwayDown_Returns503Problem_ThenQuotaCodeDuringTheCooldown()
    {
        _stubs.RateLimit(UpstreamStubs.ElevationPath);
        _stubs.Fail(UpstreamStubs.MetNorwayCompactPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();
        var body = new { polyline = PrioniaToMytikas() };

        using var first = await c.PostAsJsonAsync(U("/api/routes/analyze"), body, Ct);
        first.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await first.ProblemCode()).ShouldBe("upstream.unavailable");

        using var second = await c.PostAsJsonAsync(U("/api/routes/analyze"), body, Ct);
        second.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await second.ProblemCode()).ShouldBe("upstream.quota_exhausted");
        _stubs.Count(UpstreamStubs.ElevationPath).ShouldBe(1);
    }

    [Fact]
    public async Task ElevationUpstreamTimeout_FallsBackToMetNorway()
    {
        _stubs.Stall(UpstreamStubs.ElevationPath, UpstreamStubs.LongerThanAnyTimeout);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { polyline = PrioniaToMytikas() }, Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await res.ReadStrict<RouteAnalysis>()).Meta.Warnings.ShouldBe(["elevation.reduced_detail"]);
    }

    [Fact]
    public async Task ElevationTimeout_AndMetNorwayDown_Returns503()
    {
        _stubs.Stall(UpstreamStubs.ElevationPath, UpstreamStubs.LongerThanAnyTimeout);
        _stubs.Fail(UpstreamStubs.MetNorwayCompactPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { polyline = PrioniaToMytikas() }, Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await res.ProblemCode()).ShouldBe("upstream.unavailable");
    }

    [Fact]
    public async Task OrsWithoutApiKey_Returns503()
    {
        await using var f = new BffFactory(new Dictionary<string, string?> { ["Upstreams:OpenRouteService:ApiKey"] = "" }, _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { from = new { lat = 40.0919, lon = 22.4369 }, to = new { lat = 40.0855, lon = 22.4133 } }, Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        var problem = await res.Json();
        problem.GetProperty("code").GetString().ShouldBe("upstream.not_configured");
        problem.GetProperty("detail").GetString()!.ShouldContain("no API key is configured");
        _stubs.Count(UpstreamStubs.OrsPath).ShouldBe(0);
    }

    [Fact]
    public async Task ElevationBudgetExhausted_AndMetNorwayDown_Returns503QuotaCode()
    {
        _stubs.Fail(UpstreamStubs.MetNorwayCompactPath);
        await using var f = new BffFactory(new Dictionary<string, string?> { ["Upstreams:OpenMeteo:DailyBudget"] = "1" }, _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { polyline = PrioniaToMytikas() }, Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await res.ProblemCode()).ShouldBe("upstream.quota_exhausted");
    }
}
