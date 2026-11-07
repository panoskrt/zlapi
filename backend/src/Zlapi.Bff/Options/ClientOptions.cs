using System.ComponentModel.DataAnnotations;

namespace Zlapi.Bff.Options;

public sealed class ClientOptions
{
    public const string SectionName = "Client";

    [Required]
    public string MapStyleUrl { get; init; } = "/tiles/style.json";

    [MinLength(1)]
    public string[] SupportedLanguages { get; init; } = ["el", "en"];
}
