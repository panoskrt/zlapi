using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.IntegrationTests.Infrastructure;
using static Zlapi.Bff.IntegrationTests.Infrastructure.Api;

namespace Zlapi.Bff.IntegrationTests;

public sealed class SummitsEndpointTests : IDisposable
{
    private readonly UpstreamStubs _stubs = new();

    public void Dispose() => _stubs.Dispose();

    [Theory]
    [InlineData("Μύτικας")]
    [InlineData("μυτικας")]
    [InlineData("mytikas")]
    [InlineData("MYTIK")]
    public async Task Search_GreekAndLatin_AccentInsensitive(string q)
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var list = await (await c.GetAsync(U($"/api/summits?q={Uri.EscapeDataString(q)}"), Ct)).ReadStrict<SummitList>();

        list.Items[0].Id.ShouldBe("olympus-mytikas");
        list.Meta.Sources.ShouldNotBeEmpty();
    }

    [Fact]
    public async Task List_FeaturedAndBbox()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var featured = await (await c.GetAsync(U("/api/summits?featured=true"), Ct)).ReadStrict<SummitList>();
        featured.Items.ShouldAllBe(s => s.Featured);
        featured.Items.Count.ShouldBe(4);

        var epirus = await (await c.GetAsync(U("/api/summits?bbox=20.5,39.8,21.2,40.3"), Ct)).ReadStrict<SummitList>();
        epirus.Items.Select(s => s.Id).ShouldBe(["smolikas", "tymfi-gamila"], ignoreOrder: true);
    }

    [Theory]
    [InlineData("/api/summits?bbox=1,2,3")]
    [InlineData("/api/summits?bbox=22,40,21,41")]
    [InlineData("/api/summits/olympus-mytikas/window?date=2026-11-01")]
    [InlineData("/api/summits/olympus-mytikas/window?date=not-a-date")]
    public async Task InvalidQuery_Returns400(string url)
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U(url), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Get_UnknownSummit_Returns404Problem()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U("/api/summits/nowhere"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await res.ProblemCode()).ShouldBe("not_found");
    }

    [Fact]
    public async Task Window_UsesSummitElevation_AndScoresRecordedForecast()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-29"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        var w = await res.ReadStrict<SummitWindow>();
        w.Kind.ShouldBe(WindowKind.Forecast);
        w.Score.ShouldNotBeNull();
        w.Hourly.Count.ShouldBe(9);
        w.Hourly[0].Time.ShouldBe(new DateTimeOffset(2026, 11, 29, 8, 0, 0, TimeSpan.FromHours(2)));
        w.Factors.Count.ShouldBe(7);
        w.Factors.Single(x => x.Code == FactorCode.Fire).Status.ShouldBe(Status.Unknown); // EFFIS has no values (spike)
        w.Meta.Warnings.ShouldContain("fire.unavailable");
        w.Stale.ShouldBeFalse();
        _stubs.Urls(UpstreamStubs.ForecastPath).Single().ShouldContain("elevation=2918");
    }

    [Fact]
    public async Task Window_SecondCall_IsACacheHit()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        (await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-29"), Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-30"), Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);

        _stubs.Count(UpstreamStubs.ForecastPath).ShouldBe(1);
    }

    [Fact]
    public async Task Window_BeyondHorizon_IsClimatology()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var w = await (await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-12-20"), Ct)).ReadStrict<SummitWindow>();

        w.Kind.ShouldBe(WindowKind.Climatology);
        w.Score.ShouldBeNull();
        w.Verdict.ShouldBe(Verdict.Unknown);
        w.Headline.ShouldBe("summit.seasonal_outlook");
        w.Climatology!.TempMaxC.Count.ShouldBe(3);
        _stubs.Count(UpstreamStubs.ForecastPath).ShouldBe(0);
    }

    [Fact]
    public async Task Window_EffisFailure_FactorUnknown_Still200()
    {
        _stubs.Fail(UpstreamStubs.EffisPath);
        // Only EFFIS should fail here: give the forecast stub headroom so a loaded test run can't time it out.
        await using var f = new BffFactory(new Dictionary<string, string?> { ["Upstreams:OpenMeteo:TimeoutSeconds"] = "5" }, _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-29"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        var w = await res.ReadStrict<SummitWindow>();
        w.Factors.Single(x => x.Code == FactorCode.Fire).Status.ShouldBe(Status.Unknown);
        w.Meta.Warnings.ShouldContain("factor.unknown.fire");
    }

    [Fact]
    public async Task Window_Forecast503_Returns503()
    {
        _stubs.Fail(UpstreamStubs.ForecastPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-29"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await res.ProblemCode()).ShouldBe("upstream.unavailable");
    }

    [Fact]
    public async Task Window_ForecastTimeout_Returns503()
    {
        _stubs.Stall(UpstreamStubs.ForecastPath, TimeSpan.FromSeconds(5));
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-29"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
    }

    [Fact]
    public async Task Window_OldCachedForecast_IsServedStaleWhenUpstreamFails()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();
        (await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-29"), Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);

        _stubs.Fail(UpstreamStubs.ForecastPath);
        f.Clock.Advance(TimeSpan.FromHours(7));
        var cache = f.Services.GetRequiredService<Microsoft.Extensions.Caching.Hybrid.HybridCache>();
        await cache.RemoveAsync("fc:40.0857:22.3586:2918", Ct); // the 60-minute entry has expired; only the last good copy remains

        var w = await (await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-29"), Ct)).ReadStrict<SummitWindow>();
        w.Stale.ShouldBeTrue();
        w.Meta.Warnings.ShouldContain("forecast.stale");
    }
}
