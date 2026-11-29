using System.Net.Http.Json;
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

public sealed record OrsSettings(string Profile, string ApiKey);

/// <summary>openrouteservice directions (foot-hiking) between two waypoints (§12.2).</summary>
public sealed class OpenRouteServiceClient(HttpClient http, OrsSettings settings)
{
    public async Task<IReadOnlyList<GeoPoint>> RouteAsync(GeoPoint from, GeoPoint to, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(settings.ApiKey))
        {
            throw new UpstreamNotConfiguredException("OpenRouteService");
        }

        using var request = new HttpRequestMessage(HttpMethod.Post, $"v2/directions/{settings.Profile}/geojson")
        {
            Content = JsonContent.Create(new { coordinates = new[] { new[] { from.Lon, from.Lat }, new[] { to.Lon, to.Lat } } }),
        };
        request.Headers.TryAddWithoutValidation("Authorization", settings.ApiKey);

        using var response = await http.SendAsync(request, ct).ConfigureAwait(false);
        response.EnsureSuccessStatusCode();
        var dto = await response.Content.ReadFromJsonAsync<FeatureCollectionDto>(ct).ConfigureAwait(false);
        var coords = (dto?.Features is { Count: > 0 } features ? features[0].Geometry?.Coordinates : null)
                     ?? throw new HttpRequestException("openrouteservice returned no route.");
        return coords.Where(c => c.Count >= 2).Select(c => new GeoPoint(c[1], c[0])).ToList();
    }

    internal sealed record FeatureCollectionDto([property: JsonPropertyName("features")] IReadOnlyList<FeatureDto>? Features);

    internal sealed record FeatureDto([property: JsonPropertyName("geometry")] GeometryDto? Geometry);

    internal sealed record GeometryDto([property: JsonPropertyName("coordinates")] IReadOnlyList<IReadOnlyList<double>>? Coordinates);
}
