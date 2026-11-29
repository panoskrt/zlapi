using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Zlapi.Domain.Geo;

namespace Zlapi.Integrations.Gbif;

/// <summary>GBIF occurrence counts inside a cell polygon since 2000 (§11.7, §12.2).</summary>
public sealed class GbifClient(HttpClient http)
{
    public async Task<int> CountAsync(long taxonKey, IReadOnlyList<GeoPoint> ring, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(ring);
        var wkt = "POLYGON((" + string.Join(',', ring.Select(p => string.Create(CultureInfo.InvariantCulture, $"{p.Lon:F6} {p.Lat:F6}"))) + "))";
        var url = string.Create(
            CultureInfo.InvariantCulture,
            $"occurrence/search?taxonKey={taxonKey}&geometry={Uri.EscapeDataString(wkt)}&year={Uri.EscapeDataString("2000,*")}&limit=0");
        var dto = await http.GetFromJsonAsync<CountDto>(url, ct).ConfigureAwait(false);
        return dto?.Count ?? throw new HttpRequestException("GBIF returned no count.");
    }

    internal sealed record CountDto([property: JsonPropertyName("count")] int? Count);
}
