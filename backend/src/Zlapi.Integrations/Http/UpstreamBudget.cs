using System.Collections.Concurrent;
using System.Diagnostics.Metrics;

namespace Zlapi.Integrations.Http;

/// <summary>
/// Counts upstream calls per UTC day, in memory (PLAN.md §12.3). Cache hits never reach it.
/// </summary>
public sealed class UpstreamBudgetTracker(TimeProvider timeProvider)
{
    private readonly ConcurrentDictionary<string, DailyCount> _counts = new(StringComparer.Ordinal);
    private readonly Lock _gate = new();

    /// <summary>Consumes one call. Returns <c>false</c> when the day's budget is spent. A budget of 0 means unlimited.</summary>
    public bool TryConsume(string upstream, int dailyBudget)
    {
        ArgumentException.ThrowIfNullOrEmpty(upstream);
        ArgumentOutOfRangeException.ThrowIfNegative(dailyBudget);

        var today = DateOnly.FromDateTime(timeProvider.GetUtcNow().UtcDateTime);
        lock (_gate)
        {
            var current = _counts.TryGetValue(upstream, out var c) && c.Day == today ? c.Count : 0;
            if (dailyBudget > 0 && current >= dailyBudget)
            {
                return false;
            }

            _counts[upstream] = new DailyCount(today, current + 1);
            return true;
        }
    }

    private readonly ConcurrentDictionary<string, DateTimeOffset> _rateLimitedUntil = new(StringComparer.Ordinal);

    /// <summary>Records that the upstream answered 429 and should not be called again before <paramref name="until"/>.</summary>
    public void MarkRateLimited(string upstream, DateTimeOffset until)
    {
        ArgumentException.ThrowIfNullOrEmpty(upstream);
        _rateLimitedUntil.AddOrUpdate(upstream, until, (_, existing) => existing > until ? existing : until);
    }

    /// <summary>The tracker's clock (UTC).</summary>
    public DateTimeOffset Now => timeProvider.GetUtcNow();

    /// <summary>True while a 429 cooldown for the upstream is running.</summary>
    public bool IsRateLimited(string upstream) =>
        _rateLimitedUntil.TryGetValue(upstream, out var until) && timeProvider.GetUtcNow() < until;

    /// <summary>When the upstream may be called again after a 429: <c>Retry-After</c> if given, else Open-Meteo's
    /// limit name in the body (daily → next UTC midnight, hourly → next hour), else one minute.</summary>
    public static DateTimeOffset CooldownEnd(DateTimeOffset now, TimeSpan? retryAfter, DateTimeOffset? retryAt, string? body)
    {
        var max = now.AddDays(1);
        DateTimeOffset end;
        if (retryAfter is { } delta && delta > TimeSpan.Zero)
        {
            end = now + delta;
        }
        else if (retryAt is { } at && at > now)
        {
            end = at;
        }
        else if (body?.Contains("daily", StringComparison.OrdinalIgnoreCase) == true)
        {
            end = new DateTimeOffset(now.UtcDateTime.Date.AddDays(1), TimeSpan.Zero);
        }
        else if (body?.Contains("hourly", StringComparison.OrdinalIgnoreCase) == true)
        {
            var u = now.UtcDateTime;
            end = new DateTimeOffset(u.Year, u.Month, u.Day, u.Hour, 0, 0, TimeSpan.Zero).AddHours(1);
        }
        else
        {
            end = now.AddMinutes(1);
        }

        return end < max ? end : max;
    }

    /// <summary>Calls made today (UTC) for the upstream.</summary>
    public int UsedToday(string upstream)
    {
        var today = DateOnly.FromDateTime(timeProvider.GetUtcNow().UtcDateTime);
        return _counts.TryGetValue(upstream, out var c) && c.Day == today ? c.Count : 0;
    }

    private readonly record struct DailyCount(DateOnly Day, int Count);
}

/// <summary>
/// Innermost handler on every upstream client: each real attempt (including retries) spends budget. After a 429
/// it fails fast until the upstream's limit resets, so retries and later requests don't each wait for the
/// resilience pipeline's timeouts while the upstream keeps refusing (a spent daily quota lasts until midnight UTC).
/// </summary>
public sealed class UpstreamBudgetHandler(string upstream, int dailyBudget, UpstreamBudgetTracker tracker) : DelegatingHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (tracker.IsRateLimited(upstream) || !tracker.TryConsume(upstream, dailyBudget))
        {
            UpstreamMetrics.BudgetRejections.Add(1, new KeyValuePair<string, object?>("upstream", upstream));
            throw new UpstreamBudgetExceededException(upstream);
        }

        var response = await base.SendAsync(request, cancellationToken).ConfigureAwait(false);
        if (response.StatusCode == System.Net.HttpStatusCode.TooManyRequests)
        {
            string? body = null;
            try
            {
                await response.Content.LoadIntoBufferAsync(cancellationToken).ConfigureAwait(false);
                body = await response.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
            }
            catch (HttpRequestException)
            {
                // No body: fall back to the header or the default cooldown.
            }

            var retry = response.Headers.RetryAfter;
            tracker.MarkRateLimited(upstream, UpstreamBudgetTracker.CooldownEnd(tracker.Now, retry?.Delta, retry?.Date, body));
        }

        return response;
    }
}

/// <summary>Thrown when an upstream's daily budget is spent. Maps to 503 <c>upstream.quota_exhausted</c>.</summary>
public sealed class UpstreamBudgetExceededException : Exception
{
    public UpstreamBudgetExceededException()
        : this("unknown")
    {
    }

    public UpstreamBudgetExceededException(string upstream)
        : base($"Daily budget for upstream '{upstream}' is exhausted.")
    {
        Upstream = upstream;
    }

    public UpstreamBudgetExceededException(string message, Exception innerException)
        : base(message, innerException)
    {
        Upstream = "unknown";
    }

    public string Upstream { get; }
}

/// <summary>Upstream metrics (exported by the BFF's OpenTelemetry set-up).</summary>
public static class UpstreamMetrics
{
    public const string MeterName = "Zlapi.Upstreams";

    private static readonly Meter Meter = new(MeterName);

    /// <summary>Upstream calls refused because the daily budget was spent, tagged <c>upstream</c>.</summary>
    public static readonly Counter<long> BudgetRejections = Meter.CreateCounter<long>("zlapi.upstream.budget_rejections");
}
