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
        w.Climatology.TempMaxC[0].ShouldBeLessThanOrEqualTo(w.Climatology.TempMaxC[1]);
        w.Climatology.TempMaxC[1].ShouldBeLessThanOrEqualTo(w.Climatology.TempMaxC[2]);
        w.Meta.Warnings.ShouldBeEmpty();
        _stubs.Count(UpstreamStubs.ForecastPath).ShouldBe(0);

        // Live: one archive request per year (2005–2024) at the summit's altitude, the date ±7 days.
        var urls = _stubs.Urls(UpstreamStubs.ArchivePath);
        urls.Count.ShouldBe(20);
        urls.ShouldContain(u => u.Contains("start_date=2005-12-13&end_date=2005-12-27", StringComparison.Ordinal));
        urls.ShouldAllBe(u => u.Contains("elevation=2918", StringComparison.Ordinal));

        // Past years do not change: the outlook is kept in memory, not fetched again.
        await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-12-20"), Ct);
        _stubs.Urls(UpstreamStubs.ArchivePath).Count.ShouldBe(20);
    }

    [Fact]
    public async Task Window_BeyondHorizon_ArchiveDown_DegradesTo200WithWarning()
    {
        _stubs.Fail(UpstreamStubs.ArchivePath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var w = await (await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-12-20"), Ct)).ReadStrict<SummitWindow>();

        w.Kind.ShouldBe(WindowKind.Climatology);
        w.Climatology.ShouldBeNull();
        w.Meta.Warnings.ShouldContain("climatology.unavailable");
    }

    [Fact]
    public async Task Window_BeyondHorizon_Archive429_DegradesTo200WithWarning()
    {
        _stubs.RateLimit(UpstreamStubs.ArchivePath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-12-20"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        var w = await res.ReadStrict<SummitWindow>();
        w.Kind.ShouldBe(WindowKind.Climatology);
        w.Climatology.ShouldBeNull();
        w.Score.ShouldBeNull();
        w.Meta.Warnings.ShouldContain("climatology.unavailable");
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
    public async Task Window_OpenMeteoAndMetNorwayFail_Returns503()
    {
        _stubs.Fail(UpstreamStubs.ForecastPath);
        _stubs.Fail(UpstreamStubs.MetNorwayPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-29"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await res.ProblemCode()).ShouldBe("upstream.unavailable");
    }

    [Fact]
    public async Task Window_Forecast429_FailsFast_AndStopsCallingOpenMeteo()
    {
        // Open-Meteo's daily limit: 429 with Retry-After until the reset, hours away.
        _stubs.Server.Given(WireMock.RequestBuilders.Request.Create().WithPath(UpstreamStubs.ForecastPath)).AtPriority(1)
            .RespondWith(WireMock.ResponseBuilders.Response.Create().WithStatusCode(429).WithHeader("Retry-After", "23681")
                .WithBody("{\"error\":true,\"reason\":\"Daily API request limit exceeded. Please try again tomorrow.\"}"));
        _stubs.Fail(UpstreamStubs.MetNorwayPath, 429); // MET also rate-limited: this test is about failing fast, not the fallback
        await using var f = new BffFactory(new Dictionary<string, string?> { ["Upstreams:OpenMeteo:TimeoutSeconds"] = "10" }, _stubs);
        using var c = f.CreateClient();

        var watch = System.Diagnostics.Stopwatch.StartNew();
        using var first = await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-29"), Ct);
        first.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        watch.Elapsed.ShouldBeLessThan(TimeSpan.FromSeconds(3)); // no retry waiting on Retry-After until the 30 s total timeout
        var calls = _stubs.Count(UpstreamStubs.ForecastPath);
        calls.ShouldBe(1); // the retry is refused locally instead of hitting the limit again

        watch.Restart();
        using var second = await c.GetAsync(U("/api/summits/olympus-skolio/window?date=2026-11-29"), Ct);
        watch.Stop();

        second.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await second.ProblemCode()).ShouldBe("upstream.quota_exhausted");
        _stubs.Count(UpstreamStubs.ForecastPath).ShouldBe(calls);
        watch.Elapsed.ShouldBeLessThan(TimeSpan.FromSeconds(1));
    }

    [Fact]
    public async Task Window_ForecastTimeout_Returns503()
    {
        _stubs.Stall(UpstreamStubs.ForecastPath, UpstreamStubs.LongerThanAnyTimeout);
        _stubs.Stall(UpstreamStubs.MetNorwayPath, UpstreamStubs.LongerThanAnyTimeout);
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
        _stubs.Fail(UpstreamStubs.MetNorwayPath);
        f.Clock.Advance(TimeSpan.FromHours(7));
        var cache = f.Services.GetRequiredService<Microsoft.Extensions.Caching.Hybrid.HybridCache>();
        await cache.RemoveAsync("fc:40.0857:22.3586:2918", Ct); // the 60-minute entry has expired; only the last good copy remains

        var w = await (await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-29"), Ct)).ReadStrict<SummitWindow>();
        w.Stale.ShouldBeTrue();
        w.Meta.Warnings.ShouldContain("forecast.stale");
    }

    [Fact]
    public async Task Window_OpenMeteoFails_FallsBackToMetNorway_WithReducedDetail()
    {
        _stubs.Fail(UpstreamStubs.ForecastPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var w = await (await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-30"), Ct)).ReadStrict<SummitWindow>();

        w.Kind.ShouldBe(WindowKind.Forecast);
        w.Score.ShouldNotBeNull();
        w.Hourly.ShouldNotBeEmpty();
        w.Meta.Sources.Select(s => s.Name).ShouldContain("MET Norway");
        w.Meta.Sources.Select(s => s.Name).ShouldNotContain("Open-Meteo");
        w.Meta.Warnings.ShouldContain("forecast.reduced_detail");
        w.Meta.Warnings.ShouldContain("factor.unknown.visibility");
        Factor(w, FactorCode.Visibility).Status.ShouldBe(Status.Unknown);
        Factor(w, FactorCode.FreezingLevel).Value.ShouldNotBeNull(); // derived from the summit temperature
        Factor(w, FactorCode.Gusts).Value.ShouldNotBeNull(); // derived from wind × gust factor

        var url = _stubs.Urls(UpstreamStubs.MetNorwayPath).Single();
        url.ShouldContain("lat=40.0857");
        url.ShouldContain("lon=22.3586");
        url.ShouldContain("altitude=2918");
    }

    [Fact]
    public async Task Window_OpenMeteo429_FallsBackToMetNorway_AndKeepsUsingItDuringTheCooldown()
    {
        _stubs.RateLimit(UpstreamStubs.ForecastPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var first = await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-30"), Ct);
        first.StatusCode.ShouldBe(HttpStatusCode.OK);
        var w = await first.ReadStrict<SummitWindow>();
        w.Kind.ShouldBe(WindowKind.Forecast);
        w.Score.ShouldNotBeNull();
        w.Meta.Sources.Select(s => s.Name).ShouldContain("MET Norway");
        w.Meta.Sources.Select(s => s.Name).ShouldNotContain("Open-Meteo");
        w.Meta.Warnings.ShouldContain("forecast.reduced_detail");
        _stubs.Count(UpstreamStubs.ForecastPath).ShouldBe(1); // a 429 is not retried

        // Another summit while Open-Meteo's limit is running: no call to Open-Meteo, straight to MET Norway.
        var second = await (await c.GetAsync(U("/api/summits/olympus-skolio/window?date=2026-11-30"), Ct)).ReadStrict<SummitWindow>();
        second.Meta.Sources.Select(s => s.Name).ShouldContain("MET Norway");
        second.Meta.Warnings.ShouldContain("forecast.reduced_detail");
        _stubs.Count(UpstreamStubs.ForecastPath).ShouldBe(1);
        _stubs.Count(UpstreamStubs.MetNorwayPath).ShouldBe(2);
    }

    [Fact]
    public async Task Window_OpenMeteoBudgetSpent_FallsBackToMetNorway()
    {
        await using var f = new BffFactory(new Dictionary<string, string?> { ["Upstreams:OpenMeteo:DailyBudget"] = "1" }, _stubs);
        using var c = f.CreateClient();
        (await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-30"), Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var w = await (await c.GetAsync(U("/api/summits/olympus-skolio/window?date=2026-11-30"), Ct)).ReadStrict<SummitWindow>();

        w.Meta.Sources.Select(s => s.Name).ShouldContain("MET Norway");
        w.Meta.Warnings.ShouldContain("forecast.reduced_detail");
        _stubs.Count(UpstreamStubs.ForecastPath).ShouldBe(1);
    }

    [Fact]
    public async Task Window_OpenMeteoTimeout_FallsBackToMetNorway_WithinOneAttemptTimeout()
    {
        _stubs.Stall(UpstreamStubs.ForecastPath, UpstreamStubs.LongerThanAnyTimeout);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var watch = System.Diagnostics.Stopwatch.StartNew();
        using var res = await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-30"), Ct);
        watch.Stop();

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        var w = await res.ReadStrict<SummitWindow>();
        w.Meta.Sources.Select(s => s.Name).ShouldContain("MET Norway");
        w.Meta.Warnings.ShouldContain("forecast.reduced_detail");
        // Open-Meteo is given one attempt timeout in all (not 3 attempts), then MET Norway answers at once.
        watch.Elapsed.ShouldBeLessThan(TimeSpan.FromSeconds((2 * UpstreamStubs.TestTimeoutSeconds) + 2));
    }

    [Fact]
    public async Task Window_OpenMeteo429_AndMetNorwayDown_Returns503QuotaProblem()
    {
        _stubs.RateLimit(UpstreamStubs.ForecastPath);
        _stubs.Fail(UpstreamStubs.MetNorwayPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-30"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        res.Content.Headers.ContentType!.MediaType.ShouldBe("application/problem+json");
        (await res.ProblemCode()).ShouldBe("upstream.unavailable"); // Open-Meteo's own 429 answer, as reported upstream
    }

    [Fact]
    public async Task Window_FreshLastGoodOpenMeteo_IsPreferredOverMetNorway()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();
        (await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-30"), Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);

        _stubs.Fail(UpstreamStubs.ForecastPath);
        f.Clock.Advance(TimeSpan.FromHours(2));
        var cache = f.Services.GetRequiredService<Microsoft.Extensions.Caching.Hybrid.HybridCache>();
        await cache.RemoveAsync("fc:40.0857:22.3586:2918", Ct);

        var w = await (await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-30"), Ct)).ReadStrict<SummitWindow>();
        w.Meta.Sources.Select(s => s.Name).ShouldContain("Open-Meteo");
        w.Meta.Warnings.ShouldNotContain("forecast.reduced_detail");
        _stubs.Count(UpstreamStubs.MetNorwayPath).ShouldBe(0);
    }

    private static Factor Factor(SummitWindow w, FactorCode code) => w.Factors.Single(x => x.Code == code);
}
