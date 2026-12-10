namespace Zlapi.Bff.Dtos;

/// <summary><c>GET /api/config</c> (PLAN.md §12). Exposes only Features, Client and two Domain values.</summary>
public sealed record ClientConfig
{
    public required ClientFeatures Features { get; init; }

    public required ClientSettings Client { get; init; }
}

public sealed record ClientFeatures
{
    public required bool CalibratedTimeModel { get; init; }

    /// <summary>Offer to download the trip area's map when saving a trip offline.</summary>
    public required bool OfflineMapDownload { get; init; }
}

public sealed record ClientSettings
{
    public required string MapStyleUrl { get; init; }

    public required IReadOnlyList<string> SupportedLanguages { get; init; }

    public required int ForecastHorizonDays { get; init; }

    public required int StaleAfterHours { get; init; }
}
