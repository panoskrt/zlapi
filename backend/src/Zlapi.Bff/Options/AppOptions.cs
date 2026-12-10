using System.ComponentModel.DataAnnotations;

namespace Zlapi.Bff.Options;

/// <summary><c>Cache</c> section (PLAN.md §12.1).</summary>
public sealed class CacheOptions
{
    public const string Section = "Cache";

    [Range(1, 1440)]
    public int ForecastMinutes { get; init; } = 60;

    /// <summary>Seasonal outlook (past years' values do not change, so this can be long).</summary>
    [Range(1, 90)]
    public int ClimatologyDays { get; init; } = 30;

    [Range(1, 720)]
    public int ElevationHours { get; init; } = 24;

    [Range(1, 720)]
    public int RoutingHours { get; init; } = 24;

    [Range(1, 1440)]
    public int FireMinutes { get; init; } = 180;

    [Range(1, 90)]
    public int WildlifeDays { get; init; } = 7;
}

/// <summary><c>RateLimits</c> section (PLAN.md §12.1). Requests per minute per client IP.</summary>
public sealed class RateLimitsOptions
{
    public const string Section = "RateLimits";

    [Range(1, 10_000)]
    public int AnalyzePerMinute { get; init; } = 10;

    [Range(1, 10_000)]
    public int BriefingPerMinute { get; init; } = 10;

    [Range(1, 100_000)]
    public int DefaultPerMinute { get; init; } = 120;
}

/// <summary><c>Domain</c> section (PLAN.md §12.1).</summary>
public sealed class DomainOptions
{
    public const string Section = "Domain";

    /// <summary>D-10: protected-species cells are at least 5 km.</summary>
    [Range(5, 50)]
    public int SensitiveCellKm { get; init; } = 5;

    [Range(1, 16)]
    public int ForecastHorizonDays { get; init; } = 14;

    [Range(1, 72)]
    public int StaleAfterHours { get; init; } = 6;

    [Range(1024, 10 * 1024 * 1024)]
    public long MaxUploadBytes { get; init; } = 2_097_152;
}

/// <summary><c>ReferenceData</c> section (PLAN.md §12.1).</summary>
public sealed class ReferenceDataOptions
{
    public const string Section = "ReferenceData";

    [Required]
    [MinLength(1)]
    public string Path { get; init; } = "data";
}

/// <summary><c>Features</c> section (PLAN.md §12.1).</summary>
public sealed class FeaturesOptions
{
    public const string Section = "Features";

    public bool CalibratedTimeModel { get; init; }

    /// <summary>
    /// Lets users download the map of a trip area for offline use. Needs the basemap archive
    /// (<c>/tiles/greece.pmtiles</c>) to be served; off by default.
    /// </summary>
    public bool OfflineMapDownload { get; init; }
}

/// <summary><c>Client</c> section (PLAN.md §12.1).</summary>
public sealed class ClientOptions : IValidatableObject
{
    public const string Section = "Client";

    private static readonly string[] Allowed = ["el", "en"];

    [Required]
    [MinLength(1)]
    public string MapStyleUrl { get; init; } = "/tiles/style.json";

    /// <summary>No default: the binder appends to existing items, so a default would be duplicated.</summary>
    [MinLength(1)]
    public IReadOnlyList<string> SupportedLanguages { get; init; } = [];

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (SupportedLanguages.Any(l => !Allowed.Contains(l, StringComparer.Ordinal)))
        {
            yield return new ValidationResult("SupportedLanguages may only contain \"el\" and \"en\" (D-13).", [nameof(SupportedLanguages)]);
        }
    }
}

/// <summary><c>Telemetry</c> section (PLAN.md §12.1). The OTLP exporter is enabled only when an endpoint is set.</summary>
public sealed class TelemetryOptions : IValidatableObject
{
    public const string Section = "Telemetry";

    public string OtlpEndpoint { get; init; } = "";

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (!string.IsNullOrWhiteSpace(OtlpEndpoint) && !Uri.TryCreate(OtlpEndpoint, UriKind.Absolute, out _))
        {
            yield return new ValidationResult("OtlpEndpoint must be an absolute URL.", [nameof(OtlpEndpoint)]);
        }
    }
}
