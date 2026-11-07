using Microsoft.AspNetCore.Http.HttpResults;
using Zlapi.Bff.Dtos;

namespace Zlapi.Bff.Endpoints;

public static class BriefingsEndpoints
{
    public static IEndpointRouteBuilder MapBriefingsEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGroup("/api/briefings").WithTags("Briefings").RequireRateLimiting("briefing")
            .MapPost("/", CreateBriefingAsync)
            .WithName("CreateBriefing")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status422UnprocessableEntity)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        return app;
    }

    internal static Task<Results<Ok<Briefing>, ProblemHttpResult>> CreateBriefingAsync(
        BriefingRequest request,
        CancellationToken cancellationToken)
    {
        _ = (request, cancellationToken);
        return Task.FromResult<Results<Ok<Briefing>, ProblemHttpResult>>(ApiProblems.NotImplemented("Briefing"));
    }
}
