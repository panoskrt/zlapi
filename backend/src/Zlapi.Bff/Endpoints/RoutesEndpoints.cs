using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.Errors;
using Zlapi.Bff.Hosting;
using Zlapi.Bff.Services;

namespace Zlapi.Bff.Endpoints;

public static class RoutesEndpoints
{
    public static IEndpointRouteBuilder MapRoutesEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/routes").WithTags("Routes");

        group.MapPost("/analyze", Analyze)
            .WithName("analyzeRoute")
            .WithSummary("Analyse a route given as an encoded polyline or two waypoints.")
            .RequireRateLimiting(RateLimiting.AnalyzePolicy)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status413PayloadTooLarge)
            .ProducesProblem(StatusCodes.Status422UnprocessableEntity)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        return app;
    }

    internal static async Task<Results<Ok<RouteAnalysis>, ProblemHttpResult>> Analyze(
        AnalyzeRouteRequest request,
        [FromServices] IRouteAnalysisService service,
        CancellationToken ct) =>
        (await service.AnalyzeAsync(request, ct)).ToHttp();
}
