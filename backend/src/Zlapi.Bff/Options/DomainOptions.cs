using System.ComponentModel.DataAnnotations;

namespace Zlapi.Bff.Options;

public sealed class DomainOptions
{
    public const string SectionName = "Domain";

    [Range(5, 100)]
    public int SensitiveCellKm { get; init; } = 5;

    [Range(1, 16)]
    public int ForecastHorizonDays { get; init; } = 14;

    [Range(1, 168)]
    public int StaleAfterHours { get; init; } = 6;

    [Range(1024, 2097152)]
    public int MaxUploadBytes { get; init; } = 2_097_152;
}
