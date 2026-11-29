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

    /// <summary>Calls made today (UTC) for the upstream.</summary>
    public int UsedToday(string upstream)
    {
        var today = DateOnly.FromDateTime(timeProvider.GetUtcNow().UtcDateTime);
        return _counts.TryGetValue(upstream, out var c) && c.Day == today ? c.Count : 0;
    }

    private readonly record struct DailyCount(DateOnly Day, int Count);
}

/// <summary>Innermost handler on every upstream client: each real attempt (including retries) spends budget.</summary>
public sealed class UpstreamBudgetHandler(string upstream, int dailyBudget, UpstreamBudgetTracker tracker) : DelegatingHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (!tracker.TryConsume(upstream, dailyBudget))
        {
            UpstreamMetrics.BudgetRejections.Add(1, new KeyValuePair<string, object?>("upstream", upstream));
            throw new UpstreamBudgetExceededException(upstream);
        }

        return base.SendAsync(request, cancellationToken);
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
