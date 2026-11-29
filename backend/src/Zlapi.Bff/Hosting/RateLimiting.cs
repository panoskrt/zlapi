using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;
using Zlapi.Bff.Errors;
using Zlapi.Bff.Options;

namespace Zlapi.Bff.Hosting;

/// <summary>Fixed-window, per-client-IP rate limits (PLAN.md §12.1 <c>RateLimits</c>).</summary>
public static class RateLimiting
{
    public const string AnalyzePolicy = "analyze";
    public const string BriefingPolicy = "briefing";

    public static IServiceCollection AddZlapiRateLimiting(this IServiceCollection services)
    {
        services.AddRateLimiter(o =>
        {
            o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

            o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx =>
            {
                var limits = ctx.RequestServices.GetRequiredService<IOptions<RateLimitsOptions>>().Value;
                return PerMinute($"default:{ClientKey(ctx)}", limits.DefaultPerMinute);
            });

            o.AddPolicy(AnalyzePolicy, ctx =>
                PerMinute(ClientKey(ctx), ctx.RequestServices.GetRequiredService<IOptions<RateLimitsOptions>>().Value.AnalyzePerMinute));

            o.AddPolicy(BriefingPolicy, ctx =>
                PerMinute(ClientKey(ctx), ctx.RequestServices.GetRequiredService<IOptions<RateLimitsOptions>>().Value.BriefingPerMinute));

            o.OnRejected = async (context, ct) =>
            {
                ZlapiMetrics.RateLimitRejections.Add(1, new KeyValuePair<string, object?>("path", context.HttpContext.GetEndpoint()?.DisplayName ?? "unknown"));
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                {
                    context.HttpContext.Response.Headers.RetryAfter = ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(System.Globalization.CultureInfo.InvariantCulture);
                }

                var problems = context.HttpContext.RequestServices.GetRequiredService<IProblemDetailsService>();
                await problems.WriteAsync(new ProblemDetailsContext
                {
                    HttpContext = context.HttpContext,
                    ProblemDetails =
                    {
                        Status = StatusCodes.Status429TooManyRequests,
                        Title = "Too many requests",
                        Extensions = { [ProblemCodes.Extension] = ProblemCodes.RateLimited },
                    },
                });
            };
        });

        return services;
    }

    private static string ClientKey(HttpContext ctx) => ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown";

    private static RateLimitPartition<string> PerMinute(string key, int permits) =>
        RateLimitPartition.GetFixedWindowLimiter(key, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = permits,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
            AutoReplenishment = true,
        });
}
