using System.Globalization;
using System.Text.Json.Nodes;

namespace Zlapi.DataGen.Infra;

/// <summary>
/// Open-Meteo elevation lookups (Copernicus DEM GLO-90), ≤100 coordinates per call, with a per-coordinate disk cache
/// (<c>.cache/elevation.json</c>) so batches can change without refetching.
/// </summary>
internal sealed class Elevation(Http http)
{
    private const int BatchSize = 100;
    private static readonly string CachePath = Path.Combine(Repo.Cache, "elevation.json");
    private SortedDictionary<string, double>? cache;

    /// <summary>
    /// DEM altitude per point; null where it is not cached and Open-Meteo is rate-limited (see <see cref="Http.OpenMeteoBlocked"/>).
    /// </summary>
    public async Task<double?[]> GetAsync(IReadOnlyList<(double Lat, double Lon)> points, CancellationToken ct)
    {
        cache ??= Load();
        var keys = points.Select(p => Key(p.Lat, p.Lon)).ToArray();
        var missing = keys.Distinct(StringComparer.Ordinal).Where(k => !cache.ContainsKey(k)).Order(StringComparer.Ordinal).ToList();
        if (missing.Count > 0)
        {
            Console.WriteLine($"  elevation: {missing.Count} uncached coordinates → {(missing.Count + BatchSize - 1) / BatchSize} calls");
        }

        for (var b = 0; b < missing.Count && http.OpenMeteoBlocked is null; b += BatchSize)
        {
            var batch = missing.Skip(b).Take(BatchSize).ToList();
            var lats = string.Join(',', batch.Select(k => k.Split(',')[0]));
            var lons = string.Join(',', batch.Select(k => k.Split(',')[1]));
            var url = $"https://api.open-meteo.com/v1/elevation?latitude={lats}&longitude={lons}";
            if (!http.TrySpendOpenMeteo(Http.OpenMeteoWeight(1, 1, batch.Count)))
            {
                break;
            }

            string body;
            try
            {
                body = await http.GetJsonUncachedAsync(url, "elevation", ct).ConfigureAwait(false);
            }
            catch (QuotaExhaustedException ex)
            {
                http.OpenMeteoBlocked = ex.Message;
                Console.Error.WriteLine($"  elevation: stopping, {ex.Message}");
                break;
            }

            var values = JsonNode.Parse(body)?["elevation"]?.AsArray()
                ?? throw new InvalidDataException("Open-Meteo elevation: no 'elevation' array");
            if (values.Count != batch.Count)
            {
                throw new InvalidDataException($"Open-Meteo elevation: expected {batch.Count} values, got {values.Count}");
            }

            for (var j = 0; j < batch.Count; j++)
            {
                cache[batch[j]] = values[j]?.GetValue<double>() ?? 0;
            }

            Save();
            if ((b / BatchSize) % 10 == 9)
            {
                Console.WriteLine($"  elevation: {Math.Min(b + BatchSize, missing.Count)}/{missing.Count}");
            }
        }

        return keys.Select(k => cache.TryGetValue(k, out var v) ? v : (double?)null).ToArray();
    }

    public int CountMissing(IEnumerable<(double Lat, double Lon)> points)
    {
        cache ??= Load();
        return points.Select(p => Key(p.Lat, p.Lon)).Distinct(StringComparer.Ordinal).Count(k => !cache.ContainsKey(k));
    }

    public static string Key(double lat, double lon) =>
        string.Create(CultureInfo.InvariantCulture, $"{Geo.Round6(lat):0.######},{Geo.Round6(lon):0.######}");

    private static SortedDictionary<string, double> Load()
    {
        var dict = new SortedDictionary<string, double>(StringComparer.Ordinal);
        if (File.Exists(CachePath))
        {
            foreach (var (k, v) in JsonOut.ReadFile(CachePath).AsObject())
            {
                dict[k] = v!.GetValue<double>();
            }
        }

        return dict;
    }

    private void Save()
    {
        var obj = new JsonObject();
        foreach (var (k, v) in cache!)
        {
            obj[k] = v;
        }

        Directory.CreateDirectory(Repo.Cache);
        File.WriteAllText(CachePath, obj.ToJsonString(), JsonOut.Utf8NoBom);
    }
}
