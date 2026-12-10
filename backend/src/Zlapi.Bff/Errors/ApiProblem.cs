using Microsoft.AspNetCore.Http.HttpResults;

namespace Zlapi.Bff.Errors;

/// <summary>A domain/service failure that becomes an RFC 9457 ProblemDetails with a <c>code</c>.</summary>
public sealed record ApiProblem(int Status, string Code, string Title, string? Detail = null)
{
    public static ApiProblem Invalid(string detail) => new(StatusCodes.Status400BadRequest, ProblemCodes.RequestInvalid, "Invalid request", detail);

    public static ApiProblem NotFound(string what) => new(StatusCodes.Status404NotFound, ProblemCodes.NotFound, "Not found", what);

    public static ApiProblem Unavailable(string upstream, string? detail = null) =>
        new(StatusCodes.Status503ServiceUnavailable, ProblemCodes.UpstreamUnavailable, "Upstream unavailable", detail ?? upstream);

    public static ApiProblem QuotaExhausted(string upstream, string? detail = null) =>
        new(StatusCodes.Status503ServiceUnavailable, ProblemCodes.UpstreamQuotaExhausted, "Upstream daily budget exhausted", detail ?? upstream);

    /// <summary>The server lacks configuration for the upstream (e.g. no ORS API key): retrying will not help.</summary>
    public static ApiProblem NotConfigured(string upstream, string? detail = null) =>
        new(StatusCodes.Status503ServiceUnavailable, ProblemCodes.UpstreamNotConfigured, "Upstream not configured", detail ?? upstream);

    public ProblemHttpResult ToResult() => TypedResults.Problem(
        statusCode: Status,
        title: Title,
        detail: Detail,
        extensions: new Dictionary<string, object?> { [ProblemCodes.Extension] = Code });
}

/// <summary>Either a value or a problem.</summary>
public readonly record struct ServiceResult<T>
{
    private ServiceResult(T? value, ApiProblem? problem)
    {
        Value = value;
        Problem = problem;
    }

    public T? Value { get; }

    public ApiProblem? Problem { get; }

    public static implicit operator ServiceResult<T>(T value) => new(value, null);

#pragma warning disable CA2225 // implicit conversions are the intended construction API
    public static implicit operator ServiceResult<T>(ApiProblem problem) => new(default, problem);
#pragma warning restore CA2225
}

public static class ServiceResultExtensions
{
    public static Results<Ok<T>, ProblemHttpResult> ToHttp<T>(this ServiceResult<T> result) =>
        result.Problem is { } p ? p.ToResult() : TypedResults.Ok(result.Value!);
}
