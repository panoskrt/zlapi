using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Zlapi.Domain.Geo;

namespace Zlapi.Integrations.OpenRouteService;

/// <summary>Thrown when an upstream needs configuration that is missing (e.g. the ORS API key).</summary>
public sealed class UpstreamNotConfiguredException : Exception
{
    public UpstreamNotConfiguredException()
        : this("unknown")
    {
    }

    public UpstreamNotConfiguredException(string upstream)
        : base($"Upstream '{upstream}' is not configured.")
    {
    }

    public UpstreamNotConfiguredException(string message, Exception innerException)
        : base(message, innerException)
    {
    }
}

/// <summary>openrouteservice found no route: a point is too far from any path, or the points are not connected.</summary>
public sealed class RouteNotFoundException : Exception
{
    public RouteNotFoundException()
        : this("No route found.")
    {
    }

    public RouteNotFoundException(string message)
        : base(message)
    {
    }

    public RouteNotFoundException(string message, Exception innerException)
        : base(message, innerException)
    {
    }
}

public sealed record OrsSettings(string Profile, string ApiKey);

/// <summary>openrouteservice directions (foot-hiking) between two waypoints (§12.2).</summary>
public sealed class OpenRouteServiceClient(HttpClient http, OrsSettings settings)
{
    /// <summary>How far a clicked point may be from the nearest path (ORS defaults to 350 m, too strict for summits).</summary>
    public const int SnapRadiusM = 1000;

    // ORS error codes (https://giscience.github.io/openrouteservice/api-reference/error-codes).
    private const int PointNotFound = 2010;
    private const int RouteNotFound = 2009;

    public async Task<IReadOnlyList<GeoPoint>> RouteAsync(GeoPoint from, GeoPoint to, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(settings.ApiKey))
        {
            throw new UpstreamNotConfiguredException("OpenRouteService");
        }

        using var request = new HttpRequestMessage(HttpMethod.Post, $"v2/directions/{settings.Profile}/geojson")
        {
            Content = JsonContent.Create(new
            {
                coordinates = new[] { new[] { from.Lon, from.Lat }, new[] { to.Lon, to.Lat } },
                radiuses = new[] { SnapRadiusM, SnapRadiusM },
            }),
        };
        request.Headers.TryAddWithoutValidation("Authorization", settings.ApiKey);

        using var response = await http.SendAsync(request, ct).ConfigureAwait(false);
        if (!response.IsSuccessStatusCode)
        {
            var (code, message) = await ReadErrorAsync(response, ct).ConfigureAwait(false);
            throw code switch
            {
                PointNotFound => new RouteNotFoundException(
                    string.Create(CultureInfo.InvariantCulture, $"The {Which(message)} is more than {SnapRadiusM:N0} m from any path openrouteservice knows.")),
                RouteNotFound => new RouteNotFoundException("openrouteservice found no path connecting the two points."),
                _ => new HttpRequestException(
                    string.Create(CultureInfo.InvariantCulture, $"openrouteservice answered HTTP {(int)response.StatusCode} {response.ReasonPhrase}{(message is null ? "" : ": " + message)}"),
                    null,
                    response.StatusCode),
            };
        }

        var dto = await response.Content.ReadFromJsonAsync<FeatureCollectionDto>(ct).ConfigureAwait(false);
        var coords = (dto?.Features is { Count: > 0 } features ? features[0].Geometry?.Coordinates : null)
                     ?? throw new HttpRequestException("openrouteservice returned no route.");
        return coords.Where(c => c.Count >= 2).Select(c => new GeoPoint(c[1], c[0])).ToList();
    }

    /// <summary>"coordinate 0" is the start, "coordinate 1" the end (the coordinates themselves are not echoed).</summary>
    private static string Which(string? message) =>
        message?.Contains("coordinate 1", StringComparison.Ordinal) == true ? "end point" : "start point";

    private static async Task<(int? Code, string? Message)> ReadErrorAsync(HttpResponseMessage response, CancellationToken ct)
    {
        try
        {
            var body = await response.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;
            if (root.TryGetProperty("error", out var error))
            {
                if (error.ValueKind == JsonValueKind.String)
                {
                    return (null, error.GetString());
                }

                int? code = error.TryGetProperty("code", out var c) && c.TryGetInt32(out var n) ? n : null;
                var message = error.TryGetProperty("message", out var m) ? m.GetString() : null;
                return (code, message);
            }
        }
        catch (JsonException)
        {
            // not JSON: report the status alone
        }

        return (null, null);
    }

    internal sealed record FeatureCollectionDto([property: JsonPropertyName("features")] IReadOnlyList<FeatureDto>? Features);

    internal sealed record FeatureDto([property: JsonPropertyName("geometry")] GeometryDto? Geometry);

    internal sealed record GeometryDto([property: JsonPropertyName("coordinates")] IReadOnlyList<IReadOnlyList<double>>? Coordinates);
}
