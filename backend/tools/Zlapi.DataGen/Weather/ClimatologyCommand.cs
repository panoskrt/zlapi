using System.Globalization;
using System.Text.Json.Nodes;
using Zlapi.DataGen.Infra;

namespace Zlapi.DataGen.Weather;

/// <summary>
/// T-202 <c>climatology</c>: for each featured summit, one Open-Meteo archive call (2005–2024, <c>elevation=altM</c>,
/// Europe/Athens) and p10/p50/p90 of daily max temperature and max wind for every day of year ±7 days.
/// Percentiles use linear interpolation between order statistics (Hyndman–Fan type 7).
/// </summary>
internal sealed class ClimatologyCommand(Http http)
{
    public const int FirstYear = 2005;
    public const int LastYear = 2024;
    public const int WindowDays = 7;
    private static readonly double[] Quantiles = [0.1, 0.5, 0.9];

    /// <summary>One summit's archive call (2 variables × 20 years) as Open-Meteo counts it: ≈ 522 calls.</summary>
    public static readonly double ArchiveWeight =
        Http.OpenMeteoWeight(2, new DateOnly(LastYear, 12, 31).DayNumber - new DateOnly(FirstYear, 1, 1).DayNumber + 1);

    public async Task RunAsync(CancellationToken ct)
    {
        var summits = JsonOut.ReadFile(Path.Combine(Repo.Data, "summits.geojson"))["features"]!.AsArray()
            .Where(f => f!["properties"]!["featured"]!.GetValue<bool>())
            .Select(f => (
                Id: f!["properties"]!["id"]!.GetValue<string>(),
                AltM: f["properties"]!["altM"]!.GetValue<int>(),
                Lon: f["geometry"]!["coordinates"]![0]!.GetValue<double>(),
                Lat: f["geometry"]!["coordinates"]![1]!.GetValue<double>()))
            .OrderBy(s => s.Id, StringComparer.Ordinal)
            .ToList();

        Directory.CreateDirectory(Repo.Climatology);
        var wanted = new HashSet<string>(StringComparer.Ordinal);
        var pending = new List<string>();
        foreach (var s in summits)
        {
            var url = string.Create(
                CultureInfo.InvariantCulture,
                $"https://archive-api.open-meteo.com/v1/archive?latitude={s.Lat}&longitude={s.Lon}&elevation={s.AltM}" +
                $"&start_date={FirstYear}-01-01&end_date={LastYear}-12-31&daily=temperature_2m_max,wind_speed_10m_max&timezone=Europe%2FAthens");
            var body = Http.TryReadCache(url, "archive");
            if (body is null && http.TrySpendOpenMeteo(ArchiveWeight))
            {
                try
                {
                    body = await http.GetJsonAsync(url, "archive", null, ct).ConfigureAwait(false);
                }
                catch (QuotaExhaustedException ex)
                {
                    http.OpenMeteoBlocked = ex.Message;
                    Console.Error.WriteLine($"  archive: stopping, {ex.Message}");
                }
            }

            if (body is null)
            {
                pending.Add(s.Id);
                if (File.Exists(Path.Combine(Repo.Climatology, s.Id + ".json")))
                {
                    wanted.Add(s.Id + ".json");
                }

                continue;
            }

            var daily = JsonNode.Parse(body)!["daily"] ?? throw new InvalidDataException($"archive {s.Id}: no daily block");
            var file = Build(s.Id, s.AltM, daily);
            var name = s.Id + ".json";
            wanted.Add(name);
            JsonOut.WriteFile(Path.Combine(Repo.Climatology, name), file);
            Console.WriteLine($"  climatology/{name}");
        }

        foreach (var stale in Directory.GetFiles(Repo.Climatology, "*.json").Where(p => !wanted.Contains(Path.GetFileName(p))))
        {
            File.Delete(stale);
            Console.WriteLine($"  removed stale {Path.GetFileName(stale)}");
        }

        if (pending.Count > 0)
        {
            Console.WriteLine($"  climatology INCOMPLETE: {pending.Count} featured summits still need an archive call (Open-Meteo blocked or the run budget spent; rerun to resume): {string.Join(", ", pending)}");
        }

        Manifest.Update(null);
    }

    private static JsonObject Build(string summitId, int altM, JsonNode daily)
    {
        var times = daily["time"]!.AsArray().Select(t => DateOnly.ParseExact(t!.GetValue<string>(), "yyyy-MM-dd", CultureInfo.InvariantCulture)).ToArray();
        var temp = daily["temperature_2m_max"]!.AsArray().Select(v => v?.GetValue<double?>()).ToArray();
        var wind = daily["wind_speed_10m_max"]!.AsArray().Select(v => v?.GetValue<double?>()).ToArray();

        var days = new JsonArray();
        for (var doy = 1; doy <= 366; doy++)
        {
            var t = new List<double>();
            var w = new List<double>();
            for (var i = 0; i < times.Length; i++)
            {
                var d = Math.Abs(times[i].DayOfYear - doy);
                if (Math.Min(d, 366 - d) > WindowDays)
                {
                    continue;
                }

                if (temp[i] is { } tv)
                {
                    t.Add(tv);
                }

                if (wind[i] is { } wv)
                {
                    w.Add(wv);
                }
            }

            days.Add(new JsonObject
            {
                ["doy"] = doy,
                ["tempMaxC"] = Percentiles(t),
                ["windMaxKmh"] = Percentiles(w),
            });
        }

        return new JsonObject
        {
            ["summitId"] = summitId,
            ["altM"] = altM,
            ["years"] = new JsonArray(FirstYear, LastYear),
            ["windowDays"] = WindowDays,
            ["days"] = days,
        };
    }

    private static JsonArray Percentiles(List<double> values)
    {
        if (values.Count == 0)
        {
            throw new InvalidDataException("climatology: empty window");
        }

        values.Sort();
        var arr = new JsonArray();
        foreach (var q in Quantiles)
        {
            var h = (values.Count - 1) * q;
            var lo = (int)Math.Floor(h);
            var hi = Math.Min(lo + 1, values.Count - 1);
            var v = values[lo] + ((h - lo) * (values[hi] - values[lo]));
            arr.Add(Math.Round(v, 1, MidpointRounding.AwayFromZero));
        }

        return arr;
    }
}
