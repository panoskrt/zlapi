using System.ComponentModel.DataAnnotations;

namespace Zlapi.Bff.Options;

public sealed class CacheOptions
{
    public const string SectionName = "Cache";

    [Range(1, 1440)]
    public int ForecastMinutes { get; init; } = 60;

    [Range(1, 8760)]
    public int ElevationHours { get; init; } = 24;

    [Range(1, 8760)]
    public int RoutingHours { get; init; } = 24;

    [Range(1, 1440)]
    public int FireMinutes { get; init; } = 180;

    [Range(1, 365)]
    public int WildlifeDays { get; init; } = 7;
}
