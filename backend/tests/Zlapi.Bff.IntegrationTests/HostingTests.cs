using System.Net;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Zlapi.Bff.IntegrationTests.Infrastructure;

namespace Zlapi.Bff.IntegrationTests;

public sealed class HostingTests
{
    [Fact]
    public void Startup_Fails_WhenSensitiveCellKmIsZero()
    {
        using var factory = new BffFactory(new Dictionary<string, string?> { ["Domain:SensitiveCellKm"] = "0" });

        var ex = Should.Throw<Exception>(() => factory.CreateClient());

        Unwrap(ex).OfType<OptionsValidationException>()
            .ShouldContain(e => e.OptionsType.Name == "DomainOptions");
    }

    [Fact]
    public void Startup_Fails_WhenAnUpstreamBaseUrlIsNotAbsolute()
    {
        using var factory = new BffFactory(new Dictionary<string, string?> { ["Upstreams:Gbif:BaseUrl"] = "not a url" });

        var ex = Should.Throw<Exception>(() => factory.CreateClient());

        Unwrap(ex).OfType<OptionsValidationException>()
            .ShouldContain(e => e.OptionsType.Name == "UpstreamsOptions");
    }

    [Fact]
    public async Task ClientRoute_ReturnsSpaShell()
    {
        await using var factory = new BffFactory();
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(new Uri("/some/client/route", UriKind.Relative), TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentType?.MediaType.ShouldBe("text/html");
        (await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)).ShouldContain("<div id=\"root\"");
    }

    [Fact]
    public async Task Basemap_IsServedWithRangeRequests()
    {
        await using var factory = new BffFactory();
        var tiles = Path.Combine(factory.Services.GetRequiredService<Microsoft.AspNetCore.Hosting.IWebHostEnvironment>().WebRootPath, "tiles");
        Directory.CreateDirectory(tiles);
        var file = Path.Combine(tiles, "test-range.pmtiles");
        await File.WriteAllBytesAsync(file, [0x50, 0x4D, 0x54, 0x69, 0x6C, 0x65, 0x73], TestContext.Current.CancellationToken);
        try
        {
            using var client = factory.CreateClient();
            using var request = new HttpRequestMessage(HttpMethod.Get, "/tiles/test-range.pmtiles");
            request.Headers.Range = new System.Net.Http.Headers.RangeHeaderValue(0, 1);

            using var response = await client.SendAsync(request, TestContext.Current.CancellationToken);

            response.StatusCode.ShouldBe(HttpStatusCode.PartialContent);
            response.Content.Headers.ContentType?.MediaType.ShouldBe("application/vnd.pmtiles");
            (await response.Content.ReadAsByteArrayAsync(TestContext.Current.CancellationToken)).ShouldBe(new byte[] { 0x50, 0x4D });
        }
        finally
        {
            File.Delete(file);
        }
    }

    [Fact]
    public async Task UnknownApiPath_ReturnsProblem404_NotSpaShell()
    {
        await using var factory = new BffFactory();
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(new Uri("/api/does-not-exist", UriKind.Relative), TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        response.Content.Headers.ContentType?.MediaType.ShouldBe("application/problem+json");
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        doc.RootElement.GetProperty("code").GetString().ShouldBe("not_found");
    }

    [Theory]
    [InlineData("/health")]
    [InlineData("/health/ready")]
    public async Task HealthEndpoints_ReturnOk(string path)
    {
        await using var factory = new BffFactory();
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(new Uri(path, UriKind.Relative), TestContext.Current.CancellationToken);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task DefaultRateLimit_Exceeded_Returns429Problem()
    {
        await using var factory = new BffFactory(new Dictionary<string, string?> { ["RateLimits:DefaultPerMinute"] = "2" });
        using var client = factory.CreateClient();
        var uri = new Uri("/api/config", UriKind.Relative);

        (await client.GetAsync(uri, TestContext.Current.CancellationToken)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await client.GetAsync(uri, TestContext.Current.CancellationToken)).StatusCode.ShouldBe(HttpStatusCode.OK);
        using var third = await client.GetAsync(uri, TestContext.Current.CancellationToken);

        third.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        using var doc = JsonDocument.Parse(await third.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        doc.RootElement.GetProperty("code").GetString().ShouldBe("rate_limited");
    }

    private static IEnumerable<Exception> Unwrap(Exception ex)
    {
        for (Exception? e = ex; e is not null; e = e.InnerException)
        {
            yield return e;
            if (e is AggregateException agg)
            {
                foreach (var inner in agg.InnerExceptions.SelectMany(Unwrap))
                {
                    yield return inner;
                }
            }
        }
    }
}
