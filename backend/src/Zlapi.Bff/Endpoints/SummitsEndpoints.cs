using Microsoft.AspNetCore.Http.HttpResults;
using Zlapi.Bff.Dtos;

namespace Zlapi.Bff.Endpoints;

public static class SummitsEndpoints
{
    public static IEndpointRouteBuilder MapSummitsEndpoints(this IEndpointRouteBuilder app)
    {
        var summits = app.MapGroup("/api/summits").WithTags("Summits").RequireRateLimiting("default");
        summits.MapGet("/", ListSummits).WithName("ListSummits").ProducesProblem(StatusCodes.Status400BadRequest);
        summits.MapGet("/{id}", GetSummit).WithName("GetSummit").ProducesProblem(StatusCodes.Status404NotFound);
        summits.MapGet("/{id}/window", GetSummitWindowAsync)
            .WithName("GetSummitWindow")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status503ServiceUnavailable);

        app.MapGroup("/api/places").WithTags("Places").RequireRateLimiting("default")
            .MapGet("/", ListPlaces).WithName("ListPlaces").ProducesProblem(StatusCodes.Status400BadRequest);

        app.MapGroup("/api/fire").WithTags("Fire").RequireRateLimiting("default")
            .MapGet("/danger", GetFireDangerAsync)
            .WithName("GetFireDanger")
            .ProducesProblem(StatusCodes.Status400BadRequest);

        return app;
    }

    /// <param name="q">Search text (Greek or Latin, accent-insensitive).</param>
    /// <param name="bbox">minLon,minLat,maxLon,maxLat</param>
    /// <param name="featured">Only featured summits.</param>
    internal static Results<Ok<SummitList>, ProblemHttpResult> ListSummits(string? q, string? bbox, bool? featured)
    {
        _ = (q, bbox, featured);
        return ApiProblems.NotImplemented("Summit list");
    }

    internal static Results<Ok<SummitRef>, ProblemHttpResult> GetSummit(string id)
    {
        _ = id;
        return ApiProblems.NotImplemented("Summit detail");
    }

    /// <param name="id">Summit slug.</param>
    /// <param name="date">YYYY-MM-DD (Europe/Athens).</param>
    internal static Task<Results<Ok<SummitWindow>, ProblemHttpResult>> GetSummitWindowAsync(
        string id,
        string date,
        CancellationToken cancellationToken)
    {
        _ = (id, date, cancellationToken);
        return Task.FromResult<Results<Ok<SummitWindow>, ProblemHttpResult>>(ApiProblems.NotImplemented("Summit window"));
    }

    internal static Results<Ok<PlaceList>, ProblemHttpResult> ListPlaces(string q)
    {
        _ = q;
        return ApiProblems.NotImplemented("Place search");
    }

    /// <param name="lat">Latitude, WGS84.</param>
    /// <param name="lon">Longitude, WGS84.</param>
    /// <param name="date">YYYY-MM-DD.</param>
    internal static Task<Results<Ok<FireDanger>, ProblemHttpResult>> GetFireDangerAsync(
        double lat,
        double lon,
        string date,
        CancellationToken cancellationToken)
    {
        _ = (lat, lon, date, cancellationToken);
        return Task.FromResult<Results<Ok<FireDanger>, ProblemHttpResult>>(ApiProblems.NotImplemented("Fire danger"));
    }
}
