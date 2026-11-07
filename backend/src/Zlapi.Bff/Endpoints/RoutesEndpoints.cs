using Microsoft.AspNetCore.Http.HttpResults;
using Zlapi.Bff.Dtos;

namespace Zlapi.Bff.Endpoints;

public static class RoutesEndpoints
{
    public static IEndpointRouteBuilder MapRoutesEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/routes").WithTags("Routes");

        group.MapPost("/analyze", AnalyzeAsync)
            .WithName("AnalyzeRoute")
            .RequireRateLimiting("analyze")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status413PayloadTooLarge)
            .ProducesProblem(StatusCodes.Status422UnprocessableEntity)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        group.MapPost("/analyze-file", AnalyzeFileAsync)
            .WithName("AnalyzeRouteFile")
            .RequireRateLimiting("analyze")
            .DisableAntiforgery()
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status413PayloadTooLarge)
            .ProducesProblem(StatusCodes.Status422UnprocessableEntity)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        return app;
    }

    internal static Task<Results<Ok<RouteAnalysis>, ProblemHttpResult>> AnalyzeAsync(
        RouteAnalyzeRequest request,
        CancellationToken cancellationToken)
    {
        _ = request;
        _ = cancellationToken;
        return Task.FromResult<Results<Ok<RouteAnalysis>, ProblemHttpResult>>(ApiProblems.NotImplemented("Route analysis"));
    }

    internal static Task<Results<Ok<RouteAnalysis>, ProblemHttpResult>> AnalyzeFileAsync(
        IFormFile file,
        CancellationToken cancellationToken)
    {
        _ = file;
        _ = cancellationToken;
        return Task.FromResult<Results<Ok<RouteAnalysis>, ProblemHttpResult>>(ApiProblems.NotImplemented("Route file analysis"));
    }
}
