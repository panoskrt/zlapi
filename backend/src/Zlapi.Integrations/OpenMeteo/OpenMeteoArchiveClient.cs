using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json.Serialization;

namespace Zlapi.Integrations.OpenMeteo;

/// <summary>Daily maxima for one past date range at the requested elevation (local dates, Europe/Athens).</summary>
public sealed record DailyMaxima(IReadOnlyList<double> TempMaxC, IReadOnlyList<double> WindMaxKmh);

/// <summary>Open-Meteo Historical Weather API (ERA5 reanalysis), read live for the seasonal outlook (§11.5).</summary>
public sealed class OpenMeteoArchiveClient(HttpClient http)
{
    public async Task<DailyMaxima> GetDailyMaximaAsync(double lat, double lon, double elevationM, DateOnly start, DateOnly end, CancellationToken ct)
    {
        var url = string.Create(
            CultureInfo.InvariantCulture,
            $"archive?latitude={lat:F5}&longitude={lon:F5}&elevation={elevationM:F0}&start_date={start:yyyy-MM-dd}&end_date={end:yyyy-MM-dd}&daily=temperature_2m_max,wind_speed_10m_max&timezone=Europe%2FAthens");
        var dto = await http.GetFromJsonAsync<ArchiveDto>(url, ct).ConfigureAwait(false);
        var daily = dto?.Daily ?? throw new HttpRequestException("Open-Meteo archive has no daily block.");
        return new DailyMaxima(
            daily.TempMax?.OfType<double>().ToList() ?? [],
            daily.WindMax?.OfType<double>().ToList() ?? []);
    }

    internal sealed record ArchiveDto([property: JsonPropertyName("daily")] DailyDto? Daily);

    internal sealed record DailyDto(
        [property: JsonPropertyName("temperature_2m_max")] IReadOnlyList<double?>? TempMax,
        [property: JsonPropertyName("wind_speed_10m_max")] IReadOnlyList<double?>? WindMax);
}
