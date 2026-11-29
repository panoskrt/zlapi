using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.Errors;
using Zlapi.Bff.Services;

namespace Zlapi.Bff.Endpoints;

/// <summary>Fire danger, wildlife and herd safety endpoints.</summary>
public static class SafetyEndpoints
{
    public static IEndpointRouteBuilder MapSafetyEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGroup("/api/fire").WithTags("Fire")
            .MapGet("/danger", GetFireDanger)
            .WithName("getFireDanger")
            .ProducesProblem(StatusCodes.Status400BadRequest);

        app.MapGroup("/api/wildlife").WithTags("Wildlife")
            .MapGet("/species", GetSpecies)
            .WithName("getWildlifeSpecies")
            .WithSummary("Species likely around a point, generalized to a ≥5 km cell (D-10).")
            .ProducesProblem(StatusCodes.Status400BadRequest);

        app.MapGroup("/api/safety").WithTags("Safety")
            .MapGet("/animals", GetHerdSafety)
            .WithName("getHerdSafety")
            .WithSummary("Herd and sheepdog guidance for the cell around a point.")
            .ProducesProblem(StatusCodes.Status400BadRequest);

        return app;
    }

    internal static async Task<Results<Ok<FireDanger>, ProblemHttpResult>> GetFireDanger(
        double lat, double lon, DateOnly date, [FromServices] IFireService service, CancellationToken ct) =>
        (await service.GetAsync(lat, lon, date, ct)).ToHttp();

    internal static async Task<Results<Ok<SpeciesAtCell>, ProblemHttpResult>> GetSpecies(
        double lat, double lon, int month, [FromServices] IWildlifeService service, CancellationToken ct, int? alt = null) =>
        (await service.GetSpeciesAsync(lat, lon, alt, month, ct)).ToHttp();

    internal static Results<Ok<HerdSafety>, ProblemHttpResult> GetHerdSafety(
        double lat, double lon, int month, [FromServices] IWildlifeService service) =>
        service.GetHerdSafety(lat, lon, month).ToHttp();
}
