using Microsoft.AspNetCore.Http.HttpResults;

namespace Zlapi.Bff.Endpoints;

/// <summary>Helpers for RFC 9457 problem responses carrying a stable <c>code</c> extension.</summary>
public static class ApiProblems
{
    public static ProblemHttpResult Create(int statusCode, string code, string title, string? detail = null) =>
        TypedResults.Problem(
            statusCode: statusCode,
            title: title,
            detail: detail,
            extensions: new Dictionary<string, object?> { ["code"] = code });

    public static ProblemHttpResult NotImplemented(string operation) =>
        Create(StatusCodes.Status501NotImplemented, "server.not_implemented", $"{operation} is not implemented yet.");
}
