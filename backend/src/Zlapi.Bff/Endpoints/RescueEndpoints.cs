using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.Errors;
using Zlapi.Bff.Services;

namespace Zlapi.Bff.Endpoints;

public static class RescueEndpoints
{
    public static IEndpointRouteBuilder MapRescueEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGroup("/api/rescue").WithTags("Rescue")
            .MapGet("/context", GetContext)
            .WithName("getRescueContext")
            .WithSummary("Position formats, nearest refuge/water/helipad/road access and a rough rescue estimate.")
            .ProducesProblem(StatusCodes.Status400BadRequest);

        return app;
    }

    internal static async Task<Results<Ok<RescueContext>, ProblemHttpResult>> GetContext(
        double lat, double lon, [FromServices] IRescueService service, CancellationToken ct, int? alt = null) =>
        (await service.GetAsync(lat, lon, alt, ct)).ToHttp();
}
