using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Polly.Timeout;
using Zlapi.Integrations.Http;

namespace Zlapi.Bff.Errors;

/// <summary>Machine-readable <c>code</c> values carried by every ProblemDetails response (PLAN.md §5.2).</summary>
public static class ProblemCodes
{
    public const string Extension = "code";

    public const string RequestInvalid = "request.invalid";
    public const string NotFound = "not_found";
    public const string RateLimited = "rate_limited";
    public const string UpstreamUnavailable = "upstream.unavailable";
    public const string UpstreamQuotaExhausted = "upstream.quota_exhausted";
    public const string UpstreamNotConfigured = "upstream.not_configured";
    public const string Internal = "internal.error";

    /// <summary>Default code for a status when the producer did not set one.</summary>
    public static string ForStatus(int? status) => status switch
    {
        400 => RequestInvalid,
        404 => NotFound,
        429 => RateLimited,
        503 => UpstreamUnavailable,
        _ => Internal,
    };

    /// <summary>Adds a <c>code</c> extension when missing, so every problem response is machine-readable.</summary>
    public static void Customize(ProblemDetailsContext context)
    {
        context.ProblemDetails.Extensions.TryAdd(Extension, ForStatus(context.ProblemDetails.Status));
    }
}

/// <summary>Maps upstream failures that escape an endpoint to 503 ProblemDetails.</summary>
internal sealed class UpstreamExceptionHandler(IProblemDetailsService problemDetails) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext httpContext, Exception exception, CancellationToken cancellationToken)
    {
        var (code, title) = exception switch
        {
            UpstreamBudgetExceededException => (ProblemCodes.UpstreamQuotaExhausted, "Upstream daily budget exhausted"),
            HttpRequestException or TimeoutRejectedException => (ProblemCodes.UpstreamUnavailable, "Upstream unavailable"),
            _ => (null, null),
        };

        if (code is null)
        {
            return false;
        }

        httpContext.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
        return await problemDetails.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = httpContext,
            Exception = exception,
            ProblemDetails = new ProblemDetails
            {
                Status = StatusCodes.Status503ServiceUnavailable,
                Title = title,
                Type = "https://datatracker.ietf.org/doc/html/rfc9110#section-15.6.4",
                Extensions = { [ProblemCodes.Extension] = code },
            },
        });
    }
}
