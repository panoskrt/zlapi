using Microsoft.AspNetCore.Http.HttpResults;
using Zlapi.Bff.Dtos;

namespace Zlapi.Bff.Endpoints;

public static class RescueEndpoints
{
    public static IEndpointRouteBuilder MapRescueEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGroup("/api/rescue").WithTags("Rescue").RequireRateLimiting("default")
            .MapGet("/context", GetRescueContextAsync)
            .WithName("GetRescueContext")
            .ProducesProblem(StatusCodes.Status400BadRequest);

        return app;
    }

    internal static Task<Results<Ok<RescueContext>, ProblemHttpResult>> GetRescueContextAsync(
        double lat,
        double lon,
        CancellationToken cancellationToken)
    {
        _ = (lat, lon, cancellationToken);
        return Task.FromResult<Results<Ok<RescueContext>, ProblemHttpResult>>(ApiProblems.NotImplemented("Rescue context"));
    }
}
