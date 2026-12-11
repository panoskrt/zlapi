using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.IntegrationTests.Infrastructure;
using static Zlapi.Bff.IntegrationTests.Infrastructure.Api;

namespace Zlapi.Bff.IntegrationTests;

public sealed class BriefingEndpointTests : IDisposable
{
    private readonly UpstreamStubs _stubs = new();

    public void Dispose() => _stubs.Dispose();

    private static object Body(string date = "2026-11-29", string start = "07:00", string? summitId = null) =>
        new { polyline = PrioniaToMytikas(), date, startTime = start, summitId };

    [Fact]
    public async Task Ok_AllSectionsComposed()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/briefings"), Body(summitId: "olympus-mytikas"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        var b = await res.ReadStrict<Briefing>();
        b.Route.DistanceKm.ShouldBe(6.8, 0.2);
        b.Window!.Summit.Id.ShouldBe("olympus-mytikas");
        b.Window.Hourly.Count.ShouldBeInRange(4, 5); // arrival ±2 h
        b.Sections.Window.ShouldBe(SectionState.Degraded); // fire factor unknown (EFFIS has no values)
        b.Sections.Fire.ShouldBe(SectionState.Degraded);
        b.Sections.Wildlife.ShouldBe(SectionState.Ok);
        b.Sections.Safety.ShouldBe(SectionState.Ok);
        b.Sections.Rescue.ShouldBe(SectionState.Ok);
        b.Window.Verdict.ShouldBe(Verdict.NoGo); // the recorded late-November forecast is a no-go
        b.Verdict.ShouldBe(Verdict.NoGo); // §11.9 step 1 wins over "window section not ok → unknown"
        b.Wildlife.Count.ShouldBeInRange(1, 3);
        b.Safety.Count.ShouldBe(b.Wildlife.Count);
        b.Rescue!.Position.AltM.ShouldBe(b.Route.MaxAltM);
        b.Schedule.Select(s => s.Code).ShouldContain(ScheduleCode.Start);
        b.Schedule.Select(s => s.Code).ShouldContain(ScheduleCode.HighestPoint);
        b.Schedule.Select(s => s.Code).ShouldContain(ScheduleCode.Sunset);
        b.Schedule.Select(s => s.Time).ShouldBeInOrder();
        b.Schedule[0].Time.ShouldBe(new DateTimeOffset(2026, 11, 29, 7, 0, 0, TimeSpan.FromHours(2)));
        b.Meta.Provisional.ShouldBeTrue();
    }

    [Fact]
    public async Task WithoutSummit_UsesRouteHighPoint()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var b = await (await c.PostAsJsonAsync(U("/api/briefings"), Body(), Ct)).ReadStrict<Briefing>();

        b.Window!.Summit.Id.ShouldBe("route-highest-point");
        b.Window.Summit.AltM.ShouldBe(b.Route.MaxAltM);
    }

    [Fact]
    public async Task LateStart_TurnaroundBeforeSummit_IsCaution_OrWorse()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var b = await (await c.PostAsJsonAsync(U("/api/briefings"), Body(start: "14:30"), Ct)).ReadStrict<Briefing>();

        b.Meta.Warnings.ShouldContain("briefing.turnaround_before_summit");
        b.Schedule.Select(s => s.Code).ShouldContain(ScheduleCode.Turnaround);
    }

    [Fact]
    public async Task FireUpstream503_OnlyFireDegrades()
    {
        _stubs.Fail(UpstreamStubs.EffisPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/briefings"), Body(), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        var b = await res.ReadStrict<Briefing>();
        b.Fire!.Level.ShouldBe(FireLevel.Unavailable);
        b.Sections.Fire.ShouldBe(SectionState.Degraded);
        b.Sections.Rescue.ShouldBe(SectionState.Ok);
    }

    [Fact]
    public async Task Forecast503_WindowUnavailable_VerdictUnknown_Still200()
    {
        _stubs.Fail(UpstreamStubs.ForecastPath);
        _stubs.Fail(UpstreamStubs.MetNorwayPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var b = await (await c.PostAsJsonAsync(U("/api/briefings"), Body(), Ct)).ReadStrict<Briefing>();

        b.Window.ShouldBeNull();
        b.Sections.Window.ShouldBe(SectionState.Unavailable);
        b.Verdict.ShouldBe(Verdict.Unknown);
        b.Meta.Warnings.ShouldContain("section.degraded.window");
    }

    [Fact]
    public async Task GbifFailure_WildlifeDegraded()
    {
        _stubs.Fail(UpstreamStubs.GbifCountPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var b = await (await c.PostAsJsonAsync(U("/api/briefings"), Body(), Ct)).ReadStrict<Briefing>();

        b.Sections.Wildlife.ShouldBe(SectionState.Degraded);
        b.Sections.Window.ShouldNotBe(SectionState.Unavailable);
    }

    [Fact]
    public async Task RouteFailure_FailsWholeRequest()
    {
        _stubs.Fail(UpstreamStubs.ElevationPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.PostAsJsonAsync(U("/api/briefings"), Body(), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
        (await res.ProblemCode()).ShouldBe("upstream.unavailable");
    }

    [Fact]
    public async Task RouteTimeout_FailsWholeRequest()
    {
        _stubs.Stall(UpstreamStubs.ElevationPath, UpstreamStubs.LongerThanAnyTimeout);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        (await c.PostAsJsonAsync(U("/api/briefings"), Body(), Ct)).StatusCode.ShouldBe(HttpStatusCode.ServiceUnavailable);
    }

    [Theory]
    [InlineData("2026-11-29", "7am")]
    [InlineData("2026-11-01", "07:00")]
    public async Task Invalid_Returns400(string date, string start)
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();
        (await c.PostAsJsonAsync(U("/api/briefings"), Body(date, start), Ct)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Sections_RunInParallel()
    {
        // Warm the route cache so only the parallel sections are timed.
        await using var f = new BffFactory(new Dictionary<string, string?> { ["Upstreams:OpenMeteo:TimeoutSeconds"] = "5", ["Upstreams:Effis:TimeoutSeconds"] = "5" }, _stubs);
        using var c = f.CreateClient();
        await c.PostAsJsonAsync(U("/api/routes/analyze"), new { polyline = PrioniaToMytikas() }, Ct);
        _stubs.Delay(UpstreamStubs.ForecastPath, TimeSpan.FromMilliseconds(1500), File.ReadAllText(UpstreamStubs.Recording("openmeteo-forecast.json")));
        _stubs.Delay(UpstreamStubs.EffisPath, TimeSpan.FromMilliseconds(1500), "<x/>");

        var sw = Stopwatch.StartNew();
        (await c.PostAsJsonAsync(U("/api/briefings"), Body(), Ct)).StatusCode.ShouldBe(HttpStatusCode.OK);
        sw.Stop();

        sw.Elapsed.ShouldBeLessThan(TimeSpan.FromMilliseconds(2900)); // sequential would be ≥ 3 s
    }
}
