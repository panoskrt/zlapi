using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;

namespace Zlapi.DataGen.Infra;

/// <summary>
/// The only HTTP entry point of DataGen: polite User-Agent (no personal data), retries with exponential backoff,
/// and an on-disk response cache under <c>.cache/</c> so reruns are cheap and deterministic.
/// </summary>
internal sealed class Http : IDisposable
{
    public const string UserAgent = "zlapi-datagen/0.1 (+https://example.invalid/zlapi)";
    public const string OverpassUrl = "https://overpass-api.de/api/interpreter";

    private const int MaxAttempts = 9;

    // Politeness: minimum spacing between network calls per upstream (cache hits are free).
    private static readonly Dictionary<string, TimeSpan> MinInterval = new(StringComparer.Ordinal)
    {
        ["overpass"] = TimeSpan.FromSeconds(5),
        ["elevation"] = TimeSpan.FromSeconds(10.5), // 100 coordinates count as 100 calls; free tier = 600/min
        ["archive"] = TimeSpan.FromSeconds(65),
        ["gbif"] = TimeSpan.FromMilliseconds(500),
    };

    private readonly Dictionary<string, DateTime> lastCall = new(StringComparer.Ordinal);
    private readonly HttpClient client;

    public Http()
    {
        client = new HttpClient { Timeout = TimeSpan.FromMinutes(20) };
        client.DefaultRequestHeaders.UserAgent.ParseAdd(UserAgent);
        client.DefaultRequestHeaders.Accept.ParseAdd("application/json");
    }

    /// <summary>Set once Open-Meteo answers 429: later Open-Meteo calls are skipped and only cached data is used.</summary>
    public string? OpenMeteoBlocked { get; set; }

    /// <summary>Default <see cref="OpenMeteoBudget"/>: leaves most of the free tier's 10,000 daily calls to the running app.</summary>
    public const double DefaultOpenMeteoBudget = 3000;

    /// <summary>
    /// Open-Meteo calls this run may spend, weighted the way Open-Meteo counts them (<see cref="OpenMeteoWeight"/>).
    /// The free tier is per IP and shared with any BFF running on the same machine, so DataGen stops well before it.
    /// </summary>
    public double OpenMeteoBudget { get; set; } = DefaultOpenMeteoBudget;

    /// <summary>Weighted Open-Meteo calls spent so far this run.</summary>
    public double OpenMeteoSpent { get; private set; }

    /// <summary>
    /// Reserves <paramref name="weight"/> calls of the run's Open-Meteo budget. When it would overspend, sets
    /// <see cref="OpenMeteoBlocked"/> (later Open-Meteo work is reported as PENDING and resumes on the next run).
    /// </summary>
    public bool TrySpendOpenMeteo(double weight)
    {
        if (OpenMeteoBlocked is not null)
        {
            return false;
        }

        if (OpenMeteoSpent + weight > OpenMeteoBudget)
        {
            OpenMeteoBlocked = string.Create(
                CultureInfo.InvariantCulture,
                $"Open-Meteo budget for this run reached ({OpenMeteoSpent:0} of {OpenMeteoBudget:0} weighted calls; raise it with --om-budget=N)");
            Console.Error.WriteLine($"  {OpenMeteoBlocked}");
            return false;
        }

        OpenMeteoSpent += weight;
        return true;
    }

    /// <summary>Open-Meteo's call weight: ×(variables / 10) and ×(days / 14), each factor at least 1; ×locations.</summary>
    public static double OpenMeteoWeight(int variables, double days, int locations = 1) =>
        Math.Max(1, variables / 10.0) * Math.Max(1, days / 14.0) * locations;

    /// <summary>When true, cached responses are ignored (but still refreshed on disk).</summary>
    public static bool Refresh { get; set; }

    public void Dispose() => client.Dispose();

    /// <summary>GET a JSON document, cached forever (or for <paramref name="ttl"/>) under <c>.cache/&lt;category&gt;</c>.</summary>
    public Task<string> GetJsonAsync(string url, string category, TimeSpan? ttl, CancellationToken ct) =>
        CachedAsync(category, url, ttl, () => new HttpRequestMessage(HttpMethod.Get, url), ct);

    /// <summary>Returns the cached response for a GET, or null (no network).</summary>
    public static string? TryReadCache(string url, string category)
    {
        var path = CachePath(category, url);
        return File.Exists(path) ? File.ReadAllText(path, Encoding.UTF8) : null;
    }

    private static string CachePath(string category, string key) =>
        Path.Combine(Repo.Cache, category, Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(key))) + ".json");

    /// <summary>GET without the response cache (the caller caches at a finer grain), still paced and retried.</summary>
    public async Task<string> GetJsonUncachedAsync(string url, string category, CancellationToken ct)
    {
        await PaceAsync(category, ct).ConfigureAwait(false);
        var body = await SendWithRetryAsync(category, () => new HttpRequestMessage(HttpMethod.Get, url), ct).ConfigureAwait(false);
        lastCall[category] = DateTime.UtcNow;
        return body;
    }

    /// <summary>Runs an Overpass QL query (POST form), cached for 7 days.</summary>
    public Task<string> OverpassAsync(string query, CancellationToken ct) =>
        CachedAsync(
            "overpass",
            query,
            TimeSpan.FromDays(7),
            () => new HttpRequestMessage(HttpMethod.Post, OverpassUrl)
            {
                Content = new FormUrlEncodedContent([new KeyValuePair<string, string>("data", query)]),
            },
            ct);

    private async Task<string> CachedAsync(
        string category, string key, TimeSpan? ttl, Func<HttpRequestMessage> request, CancellationToken ct)
    {
        var path = CachePath(category, key);
        if (!Refresh && File.Exists(path) && (ttl is null || DateTime.UtcNow - File.GetLastWriteTimeUtc(path) < ttl))
        {
            return await File.ReadAllTextAsync(path, Encoding.UTF8, ct).ConfigureAwait(false);
        }

        await PaceAsync(category, ct).ConfigureAwait(false);
        var body = await SendWithRetryAsync(category, request, ct).ConfigureAwait(false);
        lastCall[category] = DateTime.UtcNow;
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        await File.WriteAllTextAsync(path, body, JsonOut.Utf8NoBom, ct).ConfigureAwait(false);
        return body;
    }

    private async Task PaceAsync(string category, CancellationToken ct)
    {
        if (MinInterval.TryGetValue(category, out var interval) && lastCall.TryGetValue(category, out var last))
        {
            var wait = last + interval - DateTime.UtcNow;
            if (wait > TimeSpan.Zero)
            {
                await Task.Delay(wait, ct).ConfigureAwait(false);
            }
        }
    }

    private async Task<string> SendWithRetryAsync(string category, Func<HttpRequestMessage> request, CancellationToken ct)
    {
        var minutelyWaits = 0;
        for (var attempt = 1; ; attempt++)
        {
            string failure;
            TimeSpan? retryAfter = null;
            try
            {
                using var req = request();
                using var res = await client.SendAsync(req, ct).ConfigureAwait(false);
                var body = await res.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
                var trimmed = body.TrimStart();
                if (res.IsSuccessStatusCode && trimmed.StartsWith('{'))
                {
                    if (category == "overpass" && body.Contains("\"remark\"", StringComparison.Ordinal)
                        && body.Contains("runtime error", StringComparison.OrdinalIgnoreCase))
                    {
                        failure = "Overpass runtime error: " + Snip(body[body.IndexOf("\"remark\"", StringComparison.Ordinal)..]);
                    }
                    else
                    {
                        return body;
                    }
                }
                else
                {
                    failure = $"HTTP {(int)res.StatusCode}: {Snip(body)}";
                    retryAfter = res.Headers.RetryAfter?.Delta;
                    if (res.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.NotFound)
                    {
                        throw new HttpRequestException($"{category}: {failure}");
                    }

                    if (res.StatusCode == HttpStatusCode.TooManyRequests)
                    {
                        // Open-Meteo free tier (600/min, 5,000/h, 10,000/day; 100 coordinates = 100 calls).
                        // Only a per-minute limit is worth a short wait; anything else stops the upstream for this run.
                        if (!body.Contains("Minutely", StringComparison.OrdinalIgnoreCase) || ++minutelyWaits > 3)
                        {
                            throw new QuotaExhaustedException($"{category}: HTTP 429 ({Snip(body)})");
                        }

                        retryAfter = TimeSpan.FromSeconds(61);
                        attempt--;
                    }
                }
            }
            catch (TaskCanceledException) when (!ct.IsCancellationRequested)
            {
                failure = "timeout";
            }
            catch (HttpRequestException ex) when (ex.StatusCode is null)
            {
                failure = ex.Message;
            }

            if (attempt >= MaxAttempts)
            {
                throw new HttpRequestException($"{category}: giving up after {attempt} attempts ({failure})");
            }

            var delay = retryAfter ?? TimeSpan.FromSeconds(Math.Min(600, 15 * Math.Pow(2, attempt - 1)));
            Console.Error.WriteLine(
                string.Create(CultureInfo.InvariantCulture, $"  {category}: attempt {attempt} failed ({failure}); retrying in {delay.TotalSeconds:0}s"));
            await Task.Delay(delay, ct).ConfigureAwait(false);
        }
    }

    private static string Snip(string s)
    {
        var one = s.ReplaceLineEndings(" ").Trim();
        return one.Length <= 160 ? one : one[..160] + "…";
    }
}

/// <summary>An upstream rejected us with HTTP 429 (free-tier quota); everything fetched so far is cached on disk.</summary>
internal sealed class QuotaExhaustedException(string message) : Exception(message);
