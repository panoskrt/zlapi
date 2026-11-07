using Microsoft.AspNetCore.Http.HttpResults;
using Zlapi.Bff.Dtos;

namespace Zlapi.Bff.Endpoints;

public static class WildlifeEndpoints
{
    public static IEndpointRouteBuilder MapWildlifeEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGroup("/api/wildlife").WithTags("Wildlife").RequireRateLimiting("default")
            .MapGet("/species", GetSpeciesAsync)
            .WithName("GetSpeciesAtCell")
            .ProducesProblem(StatusCodes.Status400BadRequest);

        app.MapGroup("/api/safety").WithTags("Safety").RequireRateLimiting("default")
            .MapGet("/animals", GetHerdSafety)
            .WithName("GetHerdSafety")
            .ProducesProblem(StatusCodes.Status400BadRequest);

        return app;
    }

    internal static Task<Results<Ok<SpeciesAtCell>, ProblemHttpResult>> GetSpeciesAsync(
        double lat,
        double lon,
        double alt,
        int month,
        CancellationToken cancellationToken)
    {
        _ = (lat, lon, alt, month, cancellationToken);
        return Task.FromResult<Results<Ok<SpeciesAtCell>, ProblemHttpResult>>(ApiProblems.NotImplemented("Species"));
    }

    internal static Results<Ok<HerdSafety>, ProblemHttpResult> GetHerdSafety(double lat, double lon, int month)
    {
        _ = (lat, lon, month);
        return ApiProblems.NotImplemented("Herd safety");
    }
}
