using System.ComponentModel.DataAnnotations;
using Zlapi.Integrations.Http;

namespace Zlapi.Bff.Options;

/// <summary><c>Upstreams</c> section (PLAN.md §12.1).</summary>
public sealed class UpstreamsOptions : IValidatableObject
{
    public const string Section = "Upstreams";

    [Required]
    [MinLength(1)]
    public required string UserAgent { get; init; }

    public required UpstreamOptions OpenMeteo { get; init; }

    /// <summary>Open-Meteo Historical Weather API: daily past values for the seasonal outlook beyond the forecast horizon.</summary>
    public required UpstreamOptions OpenMeteoArchive { get; init; }

    public required OpenRouteServiceOptions OpenRouteService { get; init; }

    public required UpstreamOptions Effis { get; init; }

    public required UpstreamOptions Gbif { get; init; }

    /// <summary>MET Norway Locationforecast: reduced-detail forecast fallback when Open-Meteo fails. Empty BaseUrl = off.</summary>
    public UpstreamOptions MetNorway { get; init; } = new();

    /// <summary>Client settings for a named upstream (see <see cref="UpstreamNames"/>).</summary>
    public UpstreamClientSettings ClientSettings(string name)
    {
        UpstreamOptions upstream = name switch
        {
            UpstreamNames.OpenMeteo => OpenMeteo,
            UpstreamNames.OpenMeteoArchive => OpenMeteoArchive,
            UpstreamNames.OpenRouteService => OpenRouteService,
            UpstreamNames.Effis => Effis,
            UpstreamNames.Gbif => Gbif,
            UpstreamNames.MetNorway => MetNorway,
            _ => throw new ArgumentOutOfRangeException(nameof(name), name, "Unknown upstream."),
        };
        return new UpstreamClientSettings(upstream.BaseUri, UserAgent, upstream.TimeoutSeconds, upstream.DailyBudget);
    }

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        // DataAnnotations does not recurse into nested objects, so validate each upstream explicitly.
        foreach (var (name, upstream) in new (string, UpstreamOptions?)[]
                 {
                     (nameof(OpenMeteo), OpenMeteo), (nameof(OpenMeteoArchive), OpenMeteoArchive), (nameof(OpenRouteService), OpenRouteService),
                     (nameof(Effis), Effis), (nameof(Gbif), Gbif), (nameof(MetNorway), MetNorway),
                 })
        {
            if (upstream is null)
            {
                yield return new ValidationResult($"{name} is required.", [name]);
                continue;
            }

            var results = new List<ValidationResult>();
            Validator.TryValidateObject(upstream, new ValidationContext(upstream), results, validateAllProperties: true);
            foreach (var r in results)
            {
                yield return new ValidationResult($"{name}: {r.ErrorMessage}", r.MemberNames.Select(m => $"{name}.{m}"));
            }
        }
    }
}

public class UpstreamOptions : IValidatableObject
{
    /// <summary>Absolute base URL. May be empty only until the upstream is chosen (e.g. EFFIS before T-007).</summary>
    public string BaseUrl { get; init; } = "";

    [Range(1, 120)]
    public int TimeoutSeconds { get; init; } = 10;

    /// <summary>Daily call budget (§12.3). 0 = unlimited.</summary>
    [Range(0, int.MaxValue)]
    public int DailyBudget { get; init; }

    public Uri? BaseUri => string.IsNullOrWhiteSpace(BaseUrl) ? null : new Uri(BaseUrl, UriKind.Absolute);

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (!string.IsNullOrWhiteSpace(BaseUrl)
            && (!Uri.TryCreate(BaseUrl, UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp)))
        {
            yield return new ValidationResult("BaseUrl must be an absolute http(s) URL.", [nameof(BaseUrl)]);
        }
    }
}

public sealed class OpenRouteServiceOptions : UpstreamOptions
{
    [Required]
    public string Profile { get; init; } = "foot-hiking";

    /// <summary>Secret: supplied only via env var / user-secrets (D-06). Empty in committed files.</summary>
    public string ApiKey { get; init; } = "";
}
