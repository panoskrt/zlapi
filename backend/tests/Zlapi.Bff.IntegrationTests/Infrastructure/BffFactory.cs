using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Zlapi.Bff.IntegrationTests.Infrastructure;

/// <summary>
/// Hosts the BFF in-process (Testing environment) against the test reference dataset and a fixed clock.
/// Without stubs, upstreams point at an unroutable address, so a test can never reach a real upstream (§6).
/// </summary>
public sealed class BffFactory(IReadOnlyDictionary<string, string?>? overrides = null, UpstreamStubs? stubs = null) : WebApplicationFactory<Program>
{
    /// <summary>"Now" for every test: 2026-11-29 09:00 Europe/Athens, the first day of the recorded forecast.</summary>
    public static readonly DateTimeOffset Now = new(2026, 11, 29, 9, 0, 0, TimeSpan.FromHours(2));

    public BffFactory()
        : this(null, null)
    {
    }

    public FakeTimeProvider Clock { get; } = new(Now);

    public static string TestDataPath => Path.Combine(AppContext.BaseDirectory, "TestData", "data");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, config) =>
        {
            var settings = new Dictionary<string, string?>(StringComparer.Ordinal)
            {
                ["Upstreams:OpenMeteo:BaseUrl"] = "http://127.0.0.1:9/openmeteo/",
                ["Upstreams:OpenRouteService:BaseUrl"] = "http://127.0.0.1:9/ors/",
                ["Upstreams:Effis:BaseUrl"] = "http://127.0.0.1:9/",
                ["Upstreams:Gbif:BaseUrl"] = "http://127.0.0.1:9/gbif/",
                ["Upstreams:MetNorway:BaseUrl"] = "http://127.0.0.1:9/metno/",
                ["ReferenceData:Path"] = TestDataPath,
                ["RateLimits:DefaultPerMinute"] = "10000",
                ["RateLimits:AnalyzePerMinute"] = "10000",
                ["RateLimits:BriefingPerMinute"] = "10000",
            };
            foreach (var (key, value) in stubs?.Config() ?? [])
            {
                settings[key] = value;
            }

            foreach (var (key, value) in overrides ?? new Dictionary<string, string?>())
            {
                settings[key] = value;
            }

            config.AddInMemoryCollection(settings);
        });
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(Clock);
        });
    }
}
