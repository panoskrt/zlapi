using System.ComponentModel.DataAnnotations;

namespace Zlapi.Bff.Options;

public sealed class RateLimitsOptions
{
    public const string SectionName = "RateLimits";

    [Range(1, 100000)]
    public int AnalyzePerMinute { get; init; } = 10;

    [Range(1, 100000)]
    public int BriefingPerMinute { get; init; } = 10;

    [Range(1, 100000)]
    public int DefaultPerMinute { get; init; } = 120;
}
