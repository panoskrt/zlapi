using System.Net;
using System.Text.Json;
using Zlapi.Bff.IntegrationTests.Infrastructure;

namespace Zlapi.Bff.IntegrationTests;

public sealed class ConfigEndpointTests
{
    [Fact]
    public async Task GetConfig_MatchesContractShape()
    {
        await using var factory = new BffFactory();
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(new Uri("/api/config", UriKind.Relative), TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        var root = doc.RootElement;

        PropertyNames(root).ShouldBe(["client", "features"], ignoreOrder: true);

        var features = root.GetProperty("features");
        PropertyNames(features).ShouldBe(["calibratedTimeModel", "offlineMapDownload"]);
        features.GetProperty("calibratedTimeModel").GetBoolean().ShouldBeFalse();
        features.GetProperty("offlineMapDownload").GetBoolean().ShouldBeFalse();

        var c = root.GetProperty("client");
        PropertyNames(c).ShouldBe(["forecastHorizonDays", "mapStyleUrl", "staleAfterHours", "supportedLanguages"], ignoreOrder: true);
        c.GetProperty("mapStyleUrl").GetString().ShouldBe("/tiles/style.json");
        c.GetProperty("supportedLanguages").EnumerateArray().Select(e => e.GetString()).ShouldBe(["el", "en"]);
        c.GetProperty("forecastHorizonDays").GetInt32().ShouldBe(14);
        c.GetProperty("staleAfterHours").GetInt32().ShouldBe(6);
    }

    [Fact]
    public async Task GetConfig_NeverLeaksUpstreamSettings()
    {
        await using var factory = new BffFactory(new Dictionary<string, string?>
        {
            ["Upstreams:OpenRouteService:ApiKey"] = "secret-test-key",
        });
        using var client = factory.CreateClient();

        var body = await client.GetStringAsync(new Uri("/api/config", UriKind.Relative), TestContext.Current.CancellationToken);

        body.ShouldNotContain("upstream", Case.Insensitive);
        body.ShouldNotContain("apiKey", Case.Insensitive);
        body.ShouldNotContain("secret-test-key");
        body.ShouldNotContain("baseUrl", Case.Insensitive);
    }

    [Fact]
    public async Task GetConfig_ReflectsConfiguredValues()
    {
        await using var factory = new BffFactory(new Dictionary<string, string?>
        {
            ["Features:CalibratedTimeModel"] = "true",
            ["Features:OfflineMapDownload"] = "true",
            ["Domain:ForecastHorizonDays"] = "10",
        });
        using var client = factory.CreateClient();

        using var doc = JsonDocument.Parse(await client.GetStringAsync(new Uri("/api/config", UriKind.Relative), TestContext.Current.CancellationToken));

        doc.RootElement.GetProperty("features").GetProperty("calibratedTimeModel").GetBoolean().ShouldBeTrue();
        doc.RootElement.GetProperty("features").GetProperty("offlineMapDownload").GetBoolean().ShouldBeTrue();
        doc.RootElement.GetProperty("client").GetProperty("forecastHorizonDays").GetInt32().ShouldBe(10);
    }

    private static string[] PropertyNames(JsonElement e) => e.EnumerateObject().Select(p => p.Name).ToArray();
}
