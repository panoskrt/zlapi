using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Zlapi.Domain.Geo;

namespace Zlapi.Integrations.Gbif;

/// <summary>Live GBIF occurrence counts since 2000 inside an area, for several taxa in one request (§11.7, §12.2).</summary>
public sealed class GbifClient(HttpClient http)
{
    /// <summary>Records per taxon key inside <paramref name="ring"/>. Keys without records are 0.</summary>
    public async Task<IReadOnlyDictionary<long, int>> CountsAsync(IReadOnlyCollection<long> taxonKeys, IReadOnlyList<GeoPoint> ring, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(taxonKeys);
        ArgumentNullException.ThrowIfNull(ring);
        var keys = taxonKeys.Distinct().Order().ToList();
        var wkt = "POLYGON((" + string.Join(',', ring.Select(p => string.Create(CultureInfo.InvariantCulture, $"{p.Lon:F6} {p.Lat:F6}"))) + "))";
        var taxa = string.Join('&', keys.Select(k => string.Create(CultureInfo.InvariantCulture, $"taxonKey={k}")));

        // facet=taxonKey counts every taxon in each record's classification, so a species key also counts its subspecies.
        var url = string.Create(
            CultureInfo.InvariantCulture,
            $"occurrence/search?{taxa}&geometry={Uri.EscapeDataString(wkt)}&year={Uri.EscapeDataString("2000,*")}&limit=0&facet=taxonKey&facetLimit=1000");
        var dto = await http.GetFromJsonAsync<SearchDto>(url, ct).ConfigureAwait(false)
            ?? throw new HttpRequestException("GBIF returned an empty answer.");
        if (dto.Count is null)
        {
            throw new HttpRequestException("GBIF returned no count.");
        }

        var counts = (dto.Facets ?? []).Where(f => f.Field == "TAXON_KEY").SelectMany(f => f.Counts ?? [])
            .Select(c => (Ok: long.TryParse(c.Name, NumberStyles.Integer, CultureInfo.InvariantCulture, out var key), Key: key, c.Count))
            .Where(c => c.Ok)
            .GroupBy(c => c.Key)
            .ToDictionary(g => g.Key, g => g.Sum(c => c.Count));
        return keys.ToDictionary(k => k, k => counts.GetValueOrDefault(k));
    }

    internal sealed record SearchDto(
        [property: JsonPropertyName("count")] int? Count,
        [property: JsonPropertyName("facets")] IReadOnlyList<FacetDto>? Facets);

    internal sealed record FacetDto(
        [property: JsonPropertyName("field")] string? Field,
        [property: JsonPropertyName("counts")] IReadOnlyList<FacetCountDto>? Counts);

    internal sealed record FacetCountDto(
        [property: JsonPropertyName("name")] string Name,
        [property: JsonPropertyName("count")] int Count);
}
