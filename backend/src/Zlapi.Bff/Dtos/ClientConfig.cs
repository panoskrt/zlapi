namespace Zlapi.Bff.Dtos;

public sealed record ClientConfig(FeatureFlags Features, ClientSettings Client);

public sealed record FeatureFlags(bool Sightings, bool CalibratedTimeModel);

public sealed record ClientSettings(
    string MapStyleUrl,
    string[] SupportedLanguages,
    int ForecastHorizonDays,
    int StaleAfterHours);
