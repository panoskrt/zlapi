using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;

namespace Zlapi.Bff.IntegrationTests.Infrastructure;

/// <summary>
/// Hosts the BFF in-process in the Testing environment. Upstreams point at an unroutable address
/// so a test can never reach a real upstream (PLAN.md §6: tests are offline).
/// </summary>
public sealed class BffFactory(IReadOnlyDictionary<string, string?>? overrides = null) : WebApplicationFactory<Program>
{
    public BffFactory()
        : this(null)
    {
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, config) =>
        {
            var settings = new Dictionary<string, string?>(StringComparer.Ordinal)
            {
                ["Upstreams:OpenMeteo:BaseUrl"] = "http://127.0.0.1:9/openmeteo/",
                ["Upstreams:OpenRouteService:BaseUrl"] = "http://127.0.0.1:9/ors/",
                ["Upstreams:Effis:BaseUrl"] = "http://127.0.0.1:9/effis/",
                ["Upstreams:Gbif:BaseUrl"] = "http://127.0.0.1:9/gbif/",
            };
            foreach (var (key, value) in overrides ?? new Dictionary<string, string?>())
            {
                settings[key] = value;
            }

            config.AddInMemoryCollection(settings);
        });
    }
}
