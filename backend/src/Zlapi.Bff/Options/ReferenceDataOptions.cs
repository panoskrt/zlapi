using System.ComponentModel.DataAnnotations;

namespace Zlapi.Bff.Options;

public sealed class ReferenceDataOptions
{
    public const string SectionName = "ReferenceData";

    [Required]
    public string Path { get; init; } = "data";
}
