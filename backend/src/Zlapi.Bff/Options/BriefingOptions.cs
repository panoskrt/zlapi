using System.ComponentModel.DataAnnotations;

namespace Zlapi.Bff.Options;

/// <summary><c>Briefing</c> section: per-section timeouts for the parallel briefing steps (§11.9).</summary>
public sealed class BriefingOptions
{
    public const string Section = "Briefing";

    [Range(1, 60)]
    public int WindowTimeoutSeconds { get; init; } = 15;

    [Range(1, 60)]
    public int FireTimeoutSeconds { get; init; } = 12;

    [Range(1, 60)]
    public int WildlifeTimeoutSeconds { get; init; } = 15;

    [Range(1, 60)]
    public int RescueTimeoutSeconds { get; init; } = 10;
}
