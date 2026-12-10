using System.Collections.Concurrent;
using System.Diagnostics.Metrics;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Zlapi.Bff.IntegrationTests.Infrastructure;
using static Zlapi.Bff.IntegrationTests.Infrastructure.Api;

namespace Zlapi.Bff.IntegrationTests;

public sealed partial class HardeningTests : IDisposable
{
    private readonly UpstreamStubs _stubs = new();

    public void Dispose() => _stubs.Dispose();

    [Theory]
    [InlineData("/api/config")]
    [InlineData("/plan")]
    [InlineData("/api/nope")]
    public async Task SecurityHeaders_OnEveryResponse(string path)
    {
        await using var f = new BffFactory(stubs: _stubs);
        using var c = f.CreateClient();

        using var res = await c.GetAsync(U(path), Ct);

        res.Headers.GetValues("X-Content-Type-Options").Single().ShouldBe("nosniff");
        res.Headers.GetValues("Referrer-Policy").Single().ShouldBe("strict-origin-when-cross-origin");
        res.Headers.GetValues("Content-Security-Policy").Single().ShouldContain("default-src 'self'");
        res.Headers.GetValues("Content-Security-Policy").Single().ShouldContain("frame-ancestors 'none'");
        res.Headers.GetValues("Content-Security-Policy").Single().ShouldContain("img-src 'self' data: blob: https://tile.openstreetmap.org;");
        res.Headers.GetValues("Content-Security-Policy").Single().ShouldContain("connect-src 'self' https://tile.openstreetmap.org;");
        res.Headers.GetValues("Strict-Transport-Security").Single().ShouldStartWith("max-age=");
    }

    [Fact]
    public async Task Metrics_CacheHitsMissesAndRateLimitRejections()
    {
        var measurements = new ConcurrentBag<(string Name, long Value, string Tags)>();
        using var listener = new MeterListener();
        listener.InstrumentPublished = (i, l) =>
        {
            if (i.Meter.Name is Hosting.ZlapiMetrics.MeterName or Integrations.Http.UpstreamMetrics.MeterName)
            {
                l.EnableMeasurementEvents(i);
            }
        };
        listener.SetMeasurementEventCallback<long>((i, v, tags, _) =>
            measurements.Add((i.Name, v, string.Join(',', tags.ToArray().Select(t => $"{t.Key}={t.Value}")))));
        listener.Start();

        await using var f = new BffFactory(new Dictionary<string, string?> { ["RateLimits:AnalyzePerMinute"] = "2" }, _stubs);
        using var c = f.CreateClient();
        var body = new { polyline = PrioniaToMytikas() };
        await c.PostAsJsonAsync(U("/api/routes/analyze"), body, Ct);
        await c.PostAsJsonAsync(U("/api/routes/analyze"), body, Ct);
        await c.PostAsJsonAsync(U("/api/routes/analyze"), body, Ct); // rejected

        measurements.ShouldContain(m => m.Name == "zlapi.cache.lookups" && m.Tags.Contains("result=miss") && m.Tags.Contains("area=elevation"));
        measurements.ShouldContain(m => m.Name == "zlapi.cache.lookups" && m.Tags.Contains("result=hit") && m.Tags.Contains("area=elevation"));
        measurements.ShouldContain(m => m.Name == "zlapi.ratelimit.rejections");
    }

    [Fact]
    public async Task Logs_NeverContainCoordinatesWithMoreThanTwoDecimals()
    {
        var sink = new ListLoggerProvider();
        await using var f = new BffFactory(stubs: _stubs).WithWebHostBuilder(b =>
            b.ConfigureServices(s => s.AddLogging(l => l.AddProvider(sink).SetMinimumLevel(LogLevel.Trace))));
        using var c = f.CreateClient();

        await c.PostAsJsonAsync(U("/api/routes/analyze"), new { polyline = PrioniaToMytikas() }, Ct);
        await c.GetAsync(U("/api/rescue/context?lat=40.08391&lon=22.3627"), Ct);
        await c.GetAsync(U("/api/wildlife/species?lat=40.08391&lon=22.3627&month=7"), Ct);
        await c.GetAsync(U("/api/summits/olympus-mytikas/window?date=2026-11-29"), Ct);
        _stubs.Fail(UpstreamStubs.ElevationPath);
        await c.GetAsync(U("/api/rescue/context?lat=40.11391&lon=22.3927"), Ct);

        sink.Messages.ShouldNotBeEmpty();
        foreach (var m in sink.Messages)
        {
            PreciseCoordinate().IsMatch(m).ShouldBeFalse($"log line leaks a precise coordinate: {m}");
        }
    }

    // A Greek latitude or longitude (19–42) with three or more decimals.
    [GeneratedRegex(@"(?<![\d.])(19|2\d|3\d|4[0-2])\.\d{3,}")]
    private static partial Regex PreciseCoordinate();

    private sealed class ListLoggerProvider : ILoggerProvider
    {
        public ConcurrentQueue<string> Messages { get; } = new();

        public ILogger CreateLogger(string categoryName) => new ListLogger(this, categoryName);

        public void Dispose()
        {
        }

        private sealed class ListLogger(ListLoggerProvider owner, string category) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state)
                where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
                owner.Messages.Enqueue($"{category}: {formatter(state, exception)} {exception?.Message}");
        }
    }
}
