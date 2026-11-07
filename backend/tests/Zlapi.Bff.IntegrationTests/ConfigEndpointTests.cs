using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;
using Microsoft.AspNetCore.Mvc.Testing;
using Shouldly;

namespace Zlapi.Bff.IntegrationTests;

public sealed class ConfigEndpointTests : IClassFixture<WebApplicationFactory<Program>>, IDisposable
{
    private readonly HttpClient _client;

    public ConfigEndpointTests(WebApplicationFactory<Program> factory)
    {
        _client = factory.CreateClient();
    }

    public void Dispose() => _client.Dispose();

    [Fact]
    public async Task ConfigReturnsOnlyBrowserSafeConfiguration()
    {
        using var response = await _client.GetAsync("/api/config", TestContext.Current.CancellationToken);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        using var body = await response.Content.ReadFromJsonAsync<JsonDocument>(TestContext.Current.CancellationToken);
        body.ShouldNotBeNull();
        body.RootElement.TryGetProperty("features", out _).ShouldBeTrue();
        body.RootElement.TryGetProperty("client", out var client).ShouldBeTrue();
        client.TryGetProperty("forecastHorizonDays", out _).ShouldBeTrue();
        client.TryGetProperty("staleAfterHours", out _).ShouldBeTrue();
        body.RootElement.TryGetProperty("upstreams", out _).ShouldBeFalse();
    }

    [Fact]
    public async Task ClientSideRoutesReturnTheApplicationShell()
    {
        using var response = await _client.GetAsync("/some/client/route", TestContext.Current.CancellationToken);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentType?.MediaType.ShouldBe("text/html");
        (await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).ShouldContain("<div id=\"root\"></div>");
    }

    [Fact]
    public void InvalidSensitiveCellSizePreventsStartup()
    {
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder.ConfigureAppConfiguration((_, configuration) =>
                configuration.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["Domain:SensitiveCellKm"] = "0"
                })));

        Assert.Throws<OptionsValidationException>(() => factory.CreateClient());
    }
}
