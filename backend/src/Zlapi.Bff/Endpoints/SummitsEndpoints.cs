using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.Errors;
using Zlapi.Bff.Hosting;
using Zlapi.Bff.Services;

namespace Zlapi.Bff.Endpoints;

public static class SummitsEndpoints
{
    public static IEndpointRouteBuilder MapSummitsEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/summits").WithTags("Summits");

        group.MapGet("/", List)
            .WithName("listSummits")
            .WithSummary("Search summits by Greek or Latin name (accent-insensitive), bbox or featured flag.")
            .ProducesProblem(StatusCodes.Status400BadRequest);

        group.MapGet("/{id}", Get)
            .WithName("getSummit")
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapGet("/{id}/window", GetWindow)
            .WithName("getSummitWindow")
            .WithSummary("Go / no-go window at summit altitude for one date (forecast or climatology).")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        group.MapGet("/{id}/routes", GetRoutes)
            .WithName("getSuggestedRoutes")
            .WithSummary("Suggested ascents: up to three routes from nearby road access points on different sides of the summit.")
            .RequireRateLimiting(RateLimiting.AnalyzePolicy)
            .ProducesProblem(StatusCodes.Status404NotFound);

        return app;
    }

    internal static Results<Ok<SummitList>, ProblemHttpResult> List(
        [FromServices] ISummitService service,
        string? q = null,
        string? bbox = null,
        bool? featured = null) =>
        service.List(q, bbox, featured).ToHttp();

    internal static Results<Ok<SummitDetail>, ProblemHttpResult> Get(string id, [FromServices] ISummitService service) =>
        service.Get(id).ToHttp();

    internal static async Task<Results<Ok<SummitWindow>, ProblemHttpResult>> GetWindow(
        string id,
        DateOnly date,
        [FromServices] ISummitService service,
        CancellationToken ct) =>
        (await service.GetWindowAsync(id, date, ct)).ToHttp();

    internal static async Task<Results<Ok<SuggestedRouteList>, ProblemHttpResult>> GetRoutes(
        string id,
        [FromServices] ISuggestedRoutesService service,
        CancellationToken ct) =>
        (await service.GetAsync(id, ct)).ToHttp();
}
