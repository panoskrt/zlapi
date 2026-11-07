using System.ComponentModel.DataAnnotations;
using Microsoft.Extensions.Options;

namespace Zlapi.Bff.Options;

public sealed class UpstreamsOptions
{
    public const string SectionName = "Upstreams";

    [Required]
    public required string UserAgent { get; init; }

    [Required]
    [ValidateObjectMembers]
    public required UpstreamEndpointOptions OpenMeteo { get; init; }

    [Required]
    [ValidateObjectMembers]
    public required OpenRouteServiceOptions OpenRouteService { get; init; }

    [Required]
    [ValidateObjectMembers]
    public required UpstreamEndpointOptions Effis { get; init; }

    [Required]
    [ValidateObjectMembers]
    public required UpstreamEndpointOptions Gbif { get; init; }
}

public class UpstreamEndpointOptions
{
    public string BaseUrl { get; init; } = string.Empty;

    [Range(1, 120)]
    public int TimeoutSeconds { get; init; } = 8;
}

public sealed class OpenRouteServiceOptions : UpstreamEndpointOptions
{
    [Required]
    public string Profile { get; init; } = "foot-hiking";

    public string ApiKey { get; init; } = string.Empty;
}
