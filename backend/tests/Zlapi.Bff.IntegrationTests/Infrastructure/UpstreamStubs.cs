using System.Globalization;
using System.Text.Json;
using WireMock.RequestBuilders;
using WireMock.ResponseBuilders;
using WireMock.Server;
using WireMock.Types;
using WireMock.Util;

namespace Zlapi.Bff.IntegrationTests.Infrastructure;

/// <summary>
/// In-process WireMock for every upstream, serving the recorded responses (T-007).
/// Elevation is synthetic and deterministic so any batch size works. Tests can make an upstream fail or stall.
/// </summary>
public sealed class UpstreamStubs : IDisposable
{
    public const string ForecastPath = "/openmeteo/forecast";
    public const string ElevationPath = "/openmeteo/elevation";
    public const string ArchivePath = "/openmeteo/archive";
    public const string OrsPath = "/ors/v2/directions/foot-hiking/geojson";
    public const string EffisPath = "/effis";
    public const string GbifCountPath = "/gbif/occurrence/search";
    public const string MetNorwayPath = "/metno/locationforecast/2.0/complete";

    /// <summary>MET Norway's compact forecast, used only for its point altitude (the elevation fallback).</summary>
    public const string MetNorwayCompactPath = "/metno/locationforecast/2.0/compact";

    public UpstreamStubs()
    {
        Server = WireMockServer.Start();
        Server.Given(Request.Create().WithPath(ForecastPath).UsingGet())
            .AtPriority(10)
            .RespondWith(Response.Create().WithHeader("Content-Type", "application/json").WithBody(File.ReadAllText(Recording("openmeteo-forecast.json"))));
        Server.Given(Request.Create().WithPath(ArchivePath).UsingGet())
            .AtPriority(10)
            .RespondWith(Response.Create().WithHeader("Content-Type", "application/json").WithBody(File.ReadAllText(Recording("openmeteo-archive.json"))));
        Server.Given(Request.Create().WithPath(ElevationPath).UsingGet())
            .AtPriority(10)
            .RespondWith(Response.Create().WithCallback(req => new WireMock.ResponseMessage
            {
                StatusCode = 200,
                Headers = new Dictionary<string, WireMockList<string>> { ["Content-Type"] = new("application/json") },
                BodyData = new BodyData { BodyAsString = Elevations(req.Query), DetectedBodyType = BodyType.String },
            }));
        Server.Given(Request.Create().WithPath(OrsPath).UsingPost())
            .AtPriority(10)
            .RespondWith(Response.Create().WithHeader("Content-Type", "application/geo+json").WithBody(File.ReadAllText(Recording("ors-directions.json"))));
        Server.Given(Request.Create().WithPath(EffisPath).UsingGet())
            .AtPriority(10)
            .RespondWith(Response.Create().WithHeader("Content-Type", "application/vnd.ogc.gml").WithBody(File.ReadAllText(Recording("effis-getfeatureinfo-empty.gml"))));
        Server.Given(Request.Create().WithPath(MetNorwayPath).UsingGet())
            .AtPriority(10)
            .RespondWith(Response.Create().WithHeader("Content-Type", "application/json").WithBody(File.ReadAllText(Recording("metno-locationforecast.json"))));
        Server.Given(Request.Create().WithPath(MetNorwayCompactPath).UsingGet())
            .AtPriority(10)
            .RespondWith(Response.Create().WithCallback(req => new WireMock.ResponseMessage
            {
                StatusCode = 200,
                Headers = new Dictionary<string, WireMockList<string>> { ["Content-Type"] = new("application/json") },
                BodyData = new BodyData { BodyAsString = MetPoint(req.Query), DetectedBodyType = BodyType.String },
            }));
        Server.Given(Request.Create().WithPath(GbifCountPath).UsingGet())
            .AtPriority(10)
            .RespondWith(Response.Create().WithHeader("Content-Type", "application/json").WithBody(GbifFacets));
    }

    /// <summary>GBIF answer for the test species: bear 9 records, chamois 20, viper none. Ancestors (1 = Animalia) are ignored.</summary>
    public const string GbifFacets = """
        {"offset":0,"limit":0,"endOfRecords":true,"count":29,"results":[],
         "facets":[{"field":"TAXON_KEY","counts":[{"name":"1","count":29},{"name":"2441118","count":20},{"name":"2433433","count":9}]}]}
        """;

    public WireMockServer Server { get; }

    public string BaseUrl => Server.Url!;

    /// <summary>Configuration pointing every upstream at the stubs, with short timeouts so failure tests stay fast.</summary>
    public Dictionary<string, string?> Config() => new(StringComparer.Ordinal)
    {
        ["Upstreams:OpenMeteo:BaseUrl"] = $"{BaseUrl}/openmeteo/",
        ["Upstreams:OpenMeteoArchive:BaseUrl"] = $"{BaseUrl}/openmeteo/",
        ["Upstreams:OpenRouteService:BaseUrl"] = $"{BaseUrl}/ors/",
        ["Upstreams:OpenRouteService:ApiKey"] = "test-key",
        ["Upstreams:Effis:BaseUrl"] = $"{BaseUrl}/",
        ["Upstreams:Gbif:BaseUrl"] = $"{BaseUrl}/gbif/",
        ["Upstreams:MetNorway:BaseUrl"] = $"{BaseUrl}/metno/",
        ["Upstreams:OpenMeteo:TimeoutSeconds"] = TestTimeout,
        ["Upstreams:OpenMeteoArchive:TimeoutSeconds"] = TestTimeout,
        ["Upstreams:OpenRouteService:TimeoutSeconds"] = TestTimeout,
        ["Upstreams:Effis:TimeoutSeconds"] = TestTimeout,
        ["Upstreams:Gbif:TimeoutSeconds"] = TestTimeout,
        ["Upstreams:MetNorway:TimeoutSeconds"] = TestTimeout,
    };

    public void Fail(string path, int status = 503) =>
        Server.Given(Request.Create().WithPath(path)).AtPriority(1).RespondWith(Response.Create().WithStatusCode(status));

    /// <summary>Open-Meteo's daily limit as it really answers: 429, Retry-After hours away, and a "daily" reason.</summary>
    public void RateLimit(string path) =>
        Server.Given(Request.Create().WithPath(path)).AtPriority(1).RespondWith(Response.Create().WithStatusCode(429).WithHeader("Retry-After", "23681")
            .WithHeader("Content-Type", "application/json")
            .WithBody("{\"error\":true,\"reason\":\"Daily API request limit exceeded. Please try again tomorrow.\"}"));

    public void Respond(string path, int status, string json) =>
        Server.Given(Request.Create().WithPath(path)).AtPriority(1).RespondWith(Response.Create().WithStatusCode(status).WithHeader("Content-Type", "application/json").WithBody(json));

    /// <summary>
    /// Per-attempt upstream timeout in tests. Generous so a slow CI runner never times out a stub that answers at once
    /// (each request may take up to 3 attempts, i.e. 9 s, before it gives up).
    /// </summary>
    public const int TestTimeoutSeconds = 3;

    private const string TestTimeout = "3"; // = TestTimeoutSeconds, as configuration text

    /// <summary>A stall longer than any request can wait (3 attempts × <see cref="TestTimeoutSeconds"/>).</summary>
    public static readonly TimeSpan LongerThanAnyTimeout = TimeSpan.FromSeconds(15);

    public void Stall(string path, TimeSpan delay) =>
        Server.Given(Request.Create().WithPath(path)).AtPriority(1).RespondWith(Response.Create().WithStatusCode(200).WithBody("{}").WithDelay(delay));

    public void Delay(string path, TimeSpan delay, string body) =>
        Server.Given(Request.Create().WithPath(path)).AtPriority(2).RespondWith(Response.Create().WithStatusCode(200).WithHeader("Content-Type", "application/json").WithBody(body).WithDelay(delay));

    public int Count(string path) => Server.LogEntries.Count(e => e.RequestMessage?.Path == path);

    public IReadOnlyList<string> Urls(string path) => Server.LogEntries.Where(e => e.RequestMessage?.Path == path).Select(e => e.RequestMessage!.Url).ToList();

    public void Dispose() => Server.Dispose();

    public static string Recording(string name) => Path.Combine(AppContext.BaseDirectory, "Recordings", name);

    /// <summary>Deterministic synthetic DEM: a cone around Mytikas, 2,900 m at the top and ~1,000 m 8 km away.</summary>
    public static double Dem(double lat, double lon)
    {
        var dKm = Math.Sqrt(Math.Pow((lat - 40.08571) * 111.0, 2) + Math.Pow((lon - 22.35861) * 85.0, 2));
        return Math.Round(Math.Max(300, 2900 - (240 * dKm)));
    }

    /// <summary>MET's coarse terrain: the synthetic DEM lowered by <see cref="MetDemOffsetM"/> (as MET's smooths peaks).</summary>
    public const double MetDemOffsetM = 150;

    private static string MetPoint(IDictionary<string, WireMockList<string>>? query)
    {
        static double Get(IDictionary<string, WireMockList<string>>? q, string key) =>
            double.Parse(q![key][0], CultureInfo.InvariantCulture);
        var (lat, lon) = (Get(query, "lat"), Get(query, "lon"));
        return JsonSerializer.Serialize(new { type = "Feature", geometry = new { type = "Point", coordinates = new[] { lon, lat, Dem(lat, lon) - MetDemOffsetM } } });
    }

    private static string Elevations(IDictionary<string, WireMockList<string>>? query)
    {
        static double[] Parse(IDictionary<string, WireMockList<string>>? q, string key) =>
            q is not null && q.TryGetValue(key, out var v)
                ? string.Join(',', v).Split(',', StringSplitOptions.RemoveEmptyEntries).Select(s => double.Parse(s, CultureInfo.InvariantCulture)).ToArray()
                : [];
        var lat = Parse(query, "latitude");
        var lon = Parse(query, "longitude");
        return JsonSerializer.Serialize(new { elevation = lat.Zip(lon, Dem).ToArray() });
    }
}
