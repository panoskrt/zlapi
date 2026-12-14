using Zlapi.Bff.Dtos;
using Zlapi.Bff.Errors;

namespace Zlapi.Bff.Services;

public interface IRouteAnalysisService
{
    Task<ServiceResult<RouteAnalysis>> AnalyzeAsync(AnalyzeRouteRequest request, CancellationToken ct);
}

public interface ISummitService
{
    ServiceResult<SummitList> List(string? q, string? bbox, bool? featured);

    ServiceResult<SummitDetail> Get(string id);

    Task<ServiceResult<SummitWindow>> GetWindowAsync(string id, DateOnly date, CancellationToken ct);
}

public interface ISuggestedRoutesService
{
    Task<ServiceResult<SuggestedRouteList>> GetAsync(string id, CancellationToken ct);
}

public interface IFireService
{
    Task<ServiceResult<FireDanger>> GetAsync(double lat, double lon, DateOnly date, CancellationToken ct);
}

public interface IWildlifeService
{
    Task<ServiceResult<SpeciesAtCell>> GetSpeciesAsync(double lat, double lon, int? altM, int month, CancellationToken ct);

    ServiceResult<HerdSafety> GetHerdSafety(double lat, double lon, int month);
}

public interface IRescueService
{
    Task<ServiceResult<RescueContext>> GetAsync(double lat, double lon, int? altM, CancellationToken ct);
}

public interface IBriefingService
{
    Task<ServiceResult<Briefing>> CreateAsync(BriefingRequest request, CancellationToken ct);
}
