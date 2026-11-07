namespace Zlapi.Bff.Options;

public sealed class FeaturesOptions
{
    public const string SectionName = "Features";

    public bool Sightings { get; init; }

    public bool CalibratedTimeModel { get; init; }
}
