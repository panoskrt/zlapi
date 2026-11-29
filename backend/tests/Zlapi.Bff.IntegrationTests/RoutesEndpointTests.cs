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
        _stubs.Server.LogEntries.Single(e => e.RequestMessage?.Path == UpstreamStubs.OrsPath)
            .RequestMessage!.Headers!["Authorization"].ShouldContain("test-key");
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
    public async Task ElevationUpstream503_Returns503()
    {
        _stubs.Fail(UpstreamStubs.ElevationPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { polyline = PrioniaToMytikas() }, Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await res.ProblemCode()).ShouldBe("upstream.unavailable");
    }

    [Fact]
    public async Task ElevationUpstreamTimeout_Returns503()
    {
        _stubs.Stall(UpstreamStubs.ElevationPath, TimeSpan.FromSeconds(5));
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
        _stubs.Count(UpstreamStubs.OrsPath).ShouldBe(0);
    }

    [Fact]
    public async Task ElevationBudgetExhausted_Returns503QuotaCode()
    {
        await using var f = new BffFactory(new Dictionary<string, string?> { ["Upstreams:OpenMeteo:DailyBudget"] = "1" }, _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/routes/analyze"), new { polyline = PrioniaToMytikas() }, Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await res.ProblemCode()).ShouldBe("upstream.quota_exhausted");
    }
}
