using System.Globalization;
using System.Xml.Linq;
using Zlapi.Domain.Weather;

namespace Zlapi.Integrations.Effis;

/// <summary>
/// EFFIS fire danger via WMS GetFeatureInfo on <c>mf010.query</c> (see docs/spikes/effis.md).
/// The public service currently returns no attribute values, so this usually yields <see cref="FireDangerLevel.Unavailable"/>.
/// </summary>
public sealed class EffisClient(HttpClient http)
{
    public async Task<(FireDangerLevel Level, double? Fwi)> GetAsync(double lat, double lon, DateOnly date, CancellationToken ct)
    {
        if (http.BaseAddress is null)
        {
            return (FireDangerLevel.Unavailable, null);
        }

        var d = 0.015;
        var url = string.Create(
            CultureInfo.InvariantCulture,
            $"effis?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo&LAYERS=mf010.query&QUERY_LAYERS=mf010.query&STYLES=&CRS=EPSG:4326&BBOX={lat - d:F4},{lon - d:F4},{lat + d:F4},{lon + d:F4}&WIDTH=3&HEIGHT=3&I=1&J=1&INFO_FORMAT=application/vnd.ogc.gml&TIME={date:yyyy-MM-dd}");
        var body = await http.GetStringAsync(url, ct).ConfigureAwait(false);
        var fwi = ParseFwi(body);
        return fwi is { } v ? (Classify(v), Math.Round(v, 1)) : (FireDangerLevel.Unavailable, null);
    }

    /// <summary>Finds a numeric <c>fwi</c>/<c>value</c> attribute in the GML feature, if any.</summary>
    internal static double? ParseFwi(string gml)
    {
        try
        {
            var doc = XDocument.Parse(gml);
            var el = doc.Descendants().FirstOrDefault(e =>
                !e.HasElements && (e.Name.LocalName.Equals("fwi", StringComparison.OrdinalIgnoreCase)
                                   || e.Name.LocalName.Equals("value", StringComparison.OrdinalIgnoreCase)
                                   || e.Name.LocalName.Equals("value_0", StringComparison.OrdinalIgnoreCase)));
            return el is not null && double.TryParse(el.Value, NumberStyles.Float, CultureInfo.InvariantCulture, out var v) && v >= 0 ? v : null;
        }
        catch (System.Xml.XmlException)
        {
            return null;
        }
    }

    /// <summary>EFFIS FWI danger classes (provisional; verify against EFFIS documentation).</summary>
    public static FireDangerLevel Classify(double fwi) => fwi switch
    {
        < 5.2 => FireDangerLevel.VeryLow,
        < 11.2 => FireDangerLevel.Low,
        < 21.3 => FireDangerLevel.Moderate,
        < 38.0 => FireDangerLevel.High,
        < 50.0 => FireDangerLevel.VeryHigh,
        _ => FireDangerLevel.Extreme,
    };
}
