using System.Globalization;
using System.Text.Json.Nodes;
using Zlapi.DataGen.Infra;

namespace Zlapi.DataGen.Osm;

/// <summary>One Overpass element reduced to a point (nodes as-is, ways/relations via <c>out center</c>).</summary>
internal sealed record OsmElement(string Type, long Id, double Lat, double Lon, IReadOnlyDictionary<string, string> Tags)
{
    /// <summary>n123 / w123 / r123.</summary>
    public string Ref => Type[0] + Id.ToString(CultureInfo.InvariantCulture);

    public string? Tag(string key) => Tags.TryGetValue(key, out var v) && !string.IsNullOrWhiteSpace(v) ? v.Trim() : null;
}

internal static class OsmData
{
    public const string GreeceArea = "area[\"ISO3166-1\"=\"GR\"][admin_level=2]->.gr;";

    // Keep the default maxsize: Overpass admits queries by declared timeout × memory, and big claims get 504s.
    public static string Header(int timeoutSeconds = 600) => $"[out:json][timeout:{timeoutSeconds}];";

    public static string Timestamp(JsonNode root) =>
        root["osm3s"]?["timestamp_osm_base"]?.GetValue<string>() ?? throw new InvalidDataException("Overpass: no osm3s.timestamp_osm_base");

    /// <summary>All elements in document order, including relations/nodes without coordinates (Lat/Lon = NaN).</summary>
    public static IEnumerable<OsmElement> Elements(JsonNode root)
    {
        foreach (var e in root["elements"]!.AsArray())
        {
            var type = e!["type"]!.GetValue<string>();
            var id = e["id"]!.GetValue<long>();
            var center = e["center"] ?? e;
            var lat = center["lat"]?.GetValue<double>() ?? double.NaN;
            var lon = center["lon"]?.GetValue<double>() ?? double.NaN;
            var tags = new Dictionary<string, string>(StringComparer.Ordinal);
            if (e["tags"] is JsonObject t)
            {
                foreach (var (k, v) in t)
                {
                    tags[k] = v!.GetValue<string>();
                }
            }

            yield return new OsmElement(type, id, lat, lon, tags);
        }
    }

    /// <summary>
    /// <c>names</c> per the data contract: el/en always present. Greek-only names get an ELOT 743 <c>en</c>;
    /// Latin-only names are copied into <c>el</c>; unnamed features get the per-kind fallback.
    /// </summary>
    public static (string El, string En) Names(OsmElement e, string fallbackEl, string fallbackEn)
    {
        var name = e.Tag("name");
        var el = e.Tag("name:el") ?? (Text.IsGreek(name) ? name : null);
        var en = e.Tag("name:en") ?? (Text.IsLatin(name) && !Text.IsGreek(name) ? name : null);
        if (el is null && en is null)
        {
            return (fallbackEl, fallbackEn);
        }

        el ??= en!;
        en ??= Text.Elot743(el);
        if (Text.IsGreek(en))
        {
            en = Text.Elot743(en);
        }

        return (el, en);
    }

    /// <summary>Parses OSM <c>ele</c> ("2917.7", "2918 m", "1.234,5") into whole metres, or null.</summary>
    public static int? ParseEle(string? ele)
    {
        if (ele is null)
        {
            return null;
        }

        var s = ele.Trim().Replace(',', '.');
        var end = 0;
        while (end < s.Length && (char.IsDigit(s[end]) || s[end] == '.' || (end == 0 && s[end] == '-')))
        {
            end++;
        }

        var rest = s[end..].Trim().ToLowerInvariant();
        if (end == 0 || (rest.Length > 0 && rest is not ("m" or "μ" or "meters" or "metres")))
        {
            return null;
        }

        return double.TryParse(s[..end], NumberStyles.Float, CultureInfo.InvariantCulture, out var v)
            ? (int)Math.Round(v, MidpointRounding.AwayFromZero)
            : null;
    }

    public static JsonObject NamesNode(string el, string en) => new() { ["el"] = el, ["en"] = en };

    public static JsonObject PointFeature(double lat, double lon, JsonObject properties) => new()
    {
        ["type"] = "Feature",
        ["geometry"] = new JsonObject
        {
            ["type"] = "Point",
            ["coordinates"] = new JsonArray(Geo.Round6(lon), Geo.Round6(lat)),
        },
        ["properties"] = properties,
    };

    public static JsonObject FeatureCollection(IEnumerable<JsonObject> features) => new()
    {
        ["type"] = "FeatureCollection",
        ["features"] = new JsonArray(features.Cast<JsonNode>().ToArray()),
    };
}
