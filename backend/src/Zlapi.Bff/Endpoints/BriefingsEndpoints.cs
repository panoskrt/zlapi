using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.Errors;
using Zlapi.Bff.Hosting;
using Zlapi.Bff.Services;

namespace Zlapi.Bff.Endpoints;

public static class BriefingsEndpoints
{
    public static IEndpointRouteBuilder MapBriefingsEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGroup("/api/briefings").WithTags("Briefings")
            .MapPost("/", Create)
            .WithName("createBriefing")
            .WithSummary("Trip briefing for one route and date: route, summit window, fire, wildlife, safety, rescue, schedule.")
            .RequireRateLimiting(RateLimiting.BriefingPolicy)
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status422UnprocessableEntity)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        return app;
    }

    internal static async Task<Results<Ok<Briefing>, ProblemHttpResult>> Create(
        BriefingRequest request, [FromServices] IBriefingService service, CancellationToken ct) =>
        (await service.CreateAsync(request, ct)).ToHttp();
}
