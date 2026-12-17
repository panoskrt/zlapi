using System.Globalization;
using System.Net;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.IntegrationTests.Infrastructure;
using static Zlapi.Bff.IntegrationTests.Infrastructure.Api;

namespace Zlapi.Bff.IntegrationTests;

public sealed class FireEndpointTests : IDisposable
{
    private readonly UpstreamStubs _stubs = new();

    public void Dispose() => _stubs.Dispose();

    [Fact]
    public async Task Ok_EffisWithoutValues_IsUnavailableWithWarning()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var r = await (await c.GetAsync(U("/api/fire/danger?lat=40.08&lon=22.36&date=2026-11-29"), Ct)).ReadStrict<FireDanger>();

        r.Level.ShouldBe(FireLevel.Unavailable);
        r.Fwi.ShouldBeNull();
        r.Meta.Warnings.ShouldContain("fire.unavailable");
        r.Meta.Sources.Single().Name.ShouldStartWith("EFFIS");
        _stubs.Urls(UpstreamStubs.EffisPath).Single().ShouldContain("TIME=2026-11-29");
    }

    [Theory]
    [InlineData("/api/fire/danger?lat=50&lon=22&date=2026-11-29")]
    [InlineData("/api/fire/danger?lat=40&lon=22")]
    public async Task Invalid_Returns400(string url)
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();
        (await c.GetAsync(U(url), Ct)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Upstream503_DegradesTo200Unavailable()
    {
        _stubs.Fail(UpstreamStubs.EffisPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U("/api/fire/danger?lat=40.08&lon=22.36&date=2026-11-29"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await res.ReadStrict<FireDanger>()).Level.ShouldBe(FireLevel.Unavailable);
    }

    [Fact]
    public async Task UpstreamTimeout_DegradesTo200Unavailable()
    {
        _stubs.Stall(UpstreamStubs.EffisPath, UpstreamStubs.LongerThanAnyTimeout);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U("/api/fire/danger?lat=40.08&lon=22.36&date=2026-11-29"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await res.ReadStrict<FireDanger>()).Level.ShouldBe(FireLevel.Unavailable);
    }

    [Fact]
    public void FwiClasses() =>
        new[] { 1.0, 6, 12, 25, 40, 60 }.Select(Integrations.Effis.EffisClient.Classify).ShouldBe(
        [
            Domain.Weather.FireDangerLevel.VeryLow, Domain.Weather.FireDangerLevel.Low, Domain.Weather.FireDangerLevel.Moderate,
            Domain.Weather.FireDangerLevel.High, Domain.Weather.FireDangerLevel.VeryHigh, Domain.Weather.FireDangerLevel.Extreme,
        ]);

    [Fact]
    public void ParseFwi_ReadsValueAttribute()
    {
        Integrations.Effis.EffisClient.ParseFwi("<a><f><fwi>31.4</fwi></f></a>").ShouldBe(31.4);
        Integrations.Effis.EffisClient.ParseFwi(File.ReadAllText(UpstreamStubs.Recording("effis-getfeatureinfo-empty.gml"))).ShouldBeNull();
        Integrations.Effis.EffisClient.ParseFwi("not xml").ShouldBeNull();
    }
}

public sealed class WildlifeEndpointTests : IDisposable
{
    private const double Lat = 40.08391;
    private const double Lon = 22.36270;
    private readonly UpstreamStubs _stubs = new();

    public void Dispose() => _stubs.Dispose();

    private static string Url(int month = 7, string extra = "") =>
        string.Create(CultureInfo.InvariantCulture, $"/api/wildlife/species?lat={Lat}&lon={Lon}&month={month}{extra}");

    [Fact]
    public async Task Ok_GeneralizedCell_RankedSpecies_WithGbifCounts()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U(Url(extra: "&alt=2000")), Ct);
        var body = await res.Content.ReadAsStringAsync(Ct);
        var r = await res.ReadStrict<SpeciesAtCell>();

        r.Cell.Id.ShouldBe("E72N887");
        r.Cell.SizeKm.ShouldBe(5);
        r.Cell.Polygon.Coordinates[0].Count.ShouldBe(5);
        r.Species.Select(s => s.Id).ShouldBe(["ursus-arctos", "rupicapra-rupicapra"]); // high_if_close before rockfall; viper has no records → omitted
        r.Species[0].GbifRecordsNearby.ShouldBe(9);
        r.Species[0].PresenceScore.ShouldBe(0.389, 0.001); // 0.15 + 0.25·log10(9)
        r.Species[0].Presence.ShouldBe(Presence.Possible);
        r.Species[1].GbifRecordsNearby.ShouldBe(20);
        r.Species[1].Presence.ShouldBe(Presence.Likely);
        r.Meta.Provisional.ShouldBeTrue();
        r.Meta.Sources.Select(s => s.Name).ShouldContain("GBIF.org");

        // One GBIF request for all species, over the cell and its 8 neighbours (3 × 5 km), since 2000.
        var url = Uri.UnescapeDataString(_stubs.Urls(UpstreamStubs.GbifCountPath).Single());
        url.ShouldContain("taxonKey=2433433");
        url.ShouldContain("taxonKey=2444308");
        url.ShouldContain("facet=taxonKey");
        url.ShouldContain("year=2000,*");

        // D-10: the input point is never echoed back.
        body.ShouldNotContain("40.08391");
        body.ShouldNotContain("22.3627");
    }

    [Fact]
    public async Task Property_ResponseOnlyContainsCellGeometry()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();
        var rng = new Random(7);
        for (var i = 0; i < 20; i++)
        {
            var lat = 39.9 + (rng.NextDouble() * 0.3);
            var lon = 22.2 + (rng.NextDouble() * 0.3);
            var r = await (await c.GetAsync(U(string.Create(CultureInfo.InvariantCulture, $"/api/wildlife/species?lat={lat:F6}&lon={lon:F6}&month=6")), Ct)).ReadStrict<SpeciesAtCell>();
            foreach (var corner in r.Cell.Polygon.Coordinates[0])
            {
                (Math.Abs(corner[1] - lat) < 1e-6 && Math.Abs(corner[0] - lon) < 1e-6).ShouldBeFalse();
            }
        }
    }

    [Theory]
    [InlineData(13, "")]
    [InlineData(0, "")]
    [InlineData(7, "&alt=9000")]
    public async Task Invalid_Returns400(int month, string extra)
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();
        (await c.GetAsync(U(Url(month, extra)), Ct)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Gbif503_NoSpecies_Warning_Still200()
    {
        _stubs.Fail(UpstreamStubs.GbifCountPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var r = await (await c.GetAsync(U(Url(extra: "&alt=1800")), Ct)).ReadStrict<SpeciesAtCell>();

        r.Species.ShouldBeEmpty(); // presence comes only from GBIF
        r.Meta.Warnings.ShouldContain("gbif.unavailable");
    }

    [Fact]
    public async Task GbifTimeout_NoSpecies_Still200()
    {
        _stubs.Stall(UpstreamStubs.GbifCountPath, UpstreamStubs.LongerThanAnyTimeout);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var r = await (await c.GetAsync(U(Url(extra: "&alt=1800")), Ct)).ReadStrict<SpeciesAtCell>();

        r.Meta.Warnings.ShouldContain("gbif.unavailable");
    }

    [Fact]
    public async Task GbifCounts_AreCachedPerCell()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        await c.GetAsync(U(Url(7, "&alt=1800")), Ct);
        await c.GetAsync(U(Url(8, "&alt=1800")), Ct);

        _stubs.Count(UpstreamStubs.GbifCountPath).ShouldBe(1); // one request per cell, whatever the month
    }

    [Fact]
    public async Task HerdSafety_ZoneActiveInSeason_DefaultGuidanceOutside()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var olympus = await (await c.GetAsync(U("/api/safety/animals?lat=40.08&lon=22.36&month=7"), Ct)).ReadStrict<HerdSafety>();
        olympus.HerdZone!.Active.ShouldBeTrue();
        olympus.HerdZone.Risk.ShouldBe(RiskLevel.Moderate);
        olympus.Guidance.Count.ShouldBe(3);

        var winter = await (await c.GetAsync(U("/api/safety/animals?lat=40.08&lon=22.36&month=1"), Ct)).ReadStrict<HerdSafety>();
        winter.HerdZone!.Active.ShouldBeFalse();

        var athens = await (await c.GetAsync(U("/api/safety/animals?lat=37.97&lon=23.72&month=7"), Ct)).ReadStrict<HerdSafety>();
        athens.HerdZone.ShouldBeNull();
        athens.Guidance[0].En.ShouldBe("General advice 1");
    }

    [Fact]
    public async Task HerdSafety_Invalid_Returns400()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();
        (await c.GetAsync(U("/api/safety/animals?lat=40.08&lon=22.36&month=14"), Ct)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }
}

public sealed class RescueEndpointTests : IDisposable
{
    private readonly UpstreamStubs _stubs = new();

    public void Dispose() => _stubs.Dispose();

    [Fact]
    public async Task WithAltitude_IsInProcess_NoUpstreamCalls()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var r = await (await c.GetAsync(U("/api/rescue/context?lat=40.08391&lon=22.3627&alt=2650"), Ct)).ReadStrict<RescueContext>();

        r.Position.Formats.Decimal.ShouldBe("40.08391, 22.36270");
        r.Position.Formats.Dms.ShouldBe("40°05′02″N 22°21′46″E");
        r.Position.Formats.Egsa87.Text.ShouldBe("X 360 258 · Y 4 438 068");
        r.Position.Formats.Utm.Zone.ShouldBe("34N");
        r.Nearest.Select(n => n.Kind).ShouldBe([PlaceKind.Refuge, PlaceKind.Water, PlaceKind.Helipad, PlaceKind.Roadhead]);
        r.Nearest[0].Id.ShouldBe("refuge-n2"); // Kakkalos is ~1 km away
        r.Nearest[0].Staffed.ShouldBe(true);
        r.Nearest.Single(n => n.Kind == PlaceKind.Roadhead).Id.ShouldBe("roadhead-n30");
        r.RescueEstimate.GroundHours.Count.ShouldBe(2);
        r.RescueEstimate.Helicopter.ShouldBe(HelicopterOutlook.WeatherDependent); // 09:00 local
        r.EmergencyNumber.ShouldBe("112");
        r.Coverage.Status.ShouldBe("unknown");
        _stubs.Server.LogEntries.ShouldBeEmpty();
    }

    [Fact]
    public async Task AtNight_HelicopterUnlikely()
    {
        await using var f = new BffFactory(stubs: _stubs);
        f.Clock.Advance(TimeSpan.FromHours(13)); // 22:00 local
        using var c = f.CreateClient();

        var r = await (await c.GetAsync(U("/api/rescue/context?lat=40.08391&lon=22.3627&alt=2650"), Ct)).ReadStrict<RescueContext>();

        r.RescueEstimate.Helicopter.ShouldBe(HelicopterOutlook.UnlikelyAtNight);
    }

    [Fact]
    public async Task WithoutAltitude_OneCachedElevationCall()
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var r = await (await c.GetAsync(U("/api/rescue/context?lat=40.08391&lon=22.3627"), Ct)).ReadStrict<RescueContext>();
        await c.GetAsync(U("/api/rescue/context?lat=40.08392&lon=22.36271"), Ct);

        r.Position.AltM.ShouldNotBeNull();
        _stubs.Count(UpstreamStubs.ElevationPath).ShouldBe(1);
    }

    [Fact]
    public async Task Elevation503_UsesMetNorwayAltitude_WithRoughWarning()
    {
        _stubs.Fail(UpstreamStubs.ElevationPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var r = await (await c.GetAsync(U("/api/rescue/context?lat=40.08391&lon=22.3627"), Ct)).ReadStrict<RescueContext>();

        r.Position.AltM.ShouldBe((int)(UpstreamStubs.Dem(40.0839, 22.3627) - UpstreamStubs.MetDemOffsetM));
        r.Meta.Warnings.ShouldContain("rescue.altitude_rough");
        r.Meta.Sources.Select(s => s.Name).ShouldContain("MET Norway");
        _stubs.Count(UpstreamStubs.MetNorwayCompactPath).ShouldBe(1);
    }

    [Fact]
    public async Task Elevation503_AndMetNorwayDown_AltNull_Warning_Still200()
    {
        _stubs.Fail(UpstreamStubs.ElevationPath);
        _stubs.Fail(UpstreamStubs.MetNorwayCompactPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var r = await (await c.GetAsync(U("/api/rescue/context?lat=40.08391&lon=22.3627"), Ct)).ReadStrict<RescueContext>();

        r.Position.AltM.ShouldBeNull();
        r.Meta.Warnings.ShouldContain("rescue.altitude_unknown");
    }

    [Fact]
    public async Task Elevation429_AndMetNorwayDown_AltNull_Warning_Still200()
    {
        _stubs.RateLimit(UpstreamStubs.ElevationPath);
        _stubs.Fail(UpstreamStubs.MetNorwayCompactPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U("/api/rescue/context?lat=40.08391&lon=22.3627"), Ct);

        res.StatusCode.ShouldBe(HttpStatusCode.OK);
        var r = await res.ReadStrict<RescueContext>();
        r.Position.AltM.ShouldBeNull();
        r.Meta.Warnings.ShouldContain("rescue.altitude_unknown");
    }

    [Fact]
    public async Task ElevationTimeout_AndMetNorwayDown_AltNull_Still200()
    {
        _stubs.Stall(UpstreamStubs.ElevationPath, UpstreamStubs.LongerThanAnyTimeout);
        _stubs.Fail(UpstreamStubs.MetNorwayCompactPath);
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        var r = await (await c.GetAsync(U("/api/rescue/context?lat=40.08391&lon=22.3627"), Ct)).ReadStrict<RescueContext>();

        r.Position.AltM.ShouldBeNull();
    }

    [Theory]
    [InlineData("/api/rescue/context?lat=48&lon=22")]
    [InlineData("/api/rescue/context?lat=40&lon=22&alt=9999")]
    [InlineData("/api/rescue/context?lat=x&lon=22")]
    public async Task Invalid_Returns400(string url)
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();
        (await c.GetAsync(U(url), Ct)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }
}
