using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Zlapi.Domain.Weather;
using Zlapi.Integrations.OpenMeteo;

namespace Zlapi.Integrations.MetNorway;

/// <summary>
/// MET Norway Locationforecast 2.0 (<c>complete</c>), the reduced-detail fallback when Open-Meteo is unavailable.
/// Free and keyless; the terms require an identifying User-Agent, at most 4 coordinate decimals and caching.
/// Outside the Nordic area it has no gusts, precipitation or thunder probability, CAPE, visibility, freezing level
/// or pressure-level winds, so those inputs stay null (their factors score as unknown) except:
/// <list type="bullet">
/// <item>freezing level, derived from the altitude-corrected summit temperature with the standard lapse rate;</item>
/// <item>thunder: an hour whose weather symbol contains "thunder" is mapped to weather code 95 with a 100 %
/// probability (a conservative reading of a deterministic thunder forecast); hours without one leave storm unknown.</item>
/// </list>
/// Steps are hourly for about 2.5 days, then 6-hourly to about 9.5 days.
/// </summary>
public sealed class MetNorwayClient(HttpClient http)
{
    /// <summary>Weather code used for a MET thunder symbol (WMO 95, thunderstorm).</summary>
    public const int ThunderCode = 95;

    private static readonly TimeZoneInfo Athens = TimeZoneInfo.FindSystemTimeZoneById("Europe/Athens");

    public async Task<Forecast> GetForecastAsync(double lat, double lon, double elevationM, CancellationToken ct)
    {
        if (http.BaseAddress is null)
        {
            throw new HttpRequestException("MET Norway is not configured.");
        }

        var url = string.Create(
            CultureInfo.InvariantCulture,
            $"locationforecast/2.0/complete?lat={Math.Round(lat, 4):F4}&lon={Math.Round(lon, 4):F4}&altitude={elevationM:F0}");
        var dto = await http.GetFromJsonAsync<ResponseDto>(url, ct).ConfigureAwait(false)
                  ?? throw new HttpRequestException("Empty MET Norway response.");
        return Map(dto, lat, lon, elevationM);
    }

    /// <summary>
    /// Ground altitude (m) of a point from MET Norway's own terrain model: the third coordinate of a
    /// <c>compact</c> answer asked without <c>altitude</c>. Coarse in steep terrain (often 100–400 m off);
    /// only a fallback when Open-Meteo's elevation API fails.
    /// </summary>
    public async Task<double> GetAltitudeAsync(double lat, double lon, CancellationToken ct)
    {
        if (http.BaseAddress is null)
        {
            throw new HttpRequestException("MET Norway is not configured.");
        }

        var url = string.Create(CultureInfo.InvariantCulture, $"locationforecast/2.0/compact?lat={Math.Round(lat, 4):F4}&lon={Math.Round(lon, 4):F4}");
        var dto = await http.GetFromJsonAsync<PointDto>(url, ct).ConfigureAwait(false);
        return dto?.Geometry?.Coordinates is { Count: >= 3 } c
            ? c[2]
            : throw new HttpRequestException("MET Norway response has no altitude.");
    }

    internal static Forecast Map(ResponseDto dto, double lat, double lon, double elevationM)
    {
        var series = dto.Properties?.Timeseries ?? throw new HttpRequestException("MET Norway response has no timeseries.");
        var hours = new List<HourlyWeather>(series.Count);
        foreach (var step in series)
        {
            var instant = step.Data?.Instant?.Details;
            if (instant?.AirTemperature is not { } temp)
            {
                continue;
            }

            var time = TimeZoneInfo.ConvertTime(step.Time, Athens);
            var (precip, symbol) = step.Data!.Next1Hours is { } one
                ? (one.Details?.PrecipitationAmount, one.Summary?.SymbolCode)
                : step.Data.Next6Hours is { } six
                    ? (six.Details?.PrecipitationAmount / 6, six.Summary?.SymbolCode)
                    : (null, null);
            var thunder = symbol?.Contains("thunder", StringComparison.OrdinalIgnoreCase) == true;
            hours.Add(new HourlyWeather(
                time,
                temp,
                instant.WindSpeed is { } ms ? Math.Round(ms * 3.6, 1) : null,
                Gust10mKmh: null,
                precip is { } p ? Math.Round(p, 2) : null,
                PrecipProbabilityPct: thunder ? 100 : null,
                WeatherCode: thunder ? ThunderCode : null,
                CapeJkg: null,
                FreezingLevelM: Math.Round(WeatherMath.FreezingLevelFromTemp(temp, elevationM)),
                VisibilityM: null,
                Wind700Kmh: null,
                Wind750Kmh: null,
                Gph700M: null,
                Gph750M: null));
        }

        var sun = new Dictionary<DateOnly, (DateTimeOffset, DateTimeOffset)>();
        foreach (var day in hours.Select(h => DateOnly.FromDateTime(h.Time.DateTime)).Distinct())
        {
            if (SolarCalculator.SunTimes(day, lat, lon) is { } s)
            {
                sun[day] = (TimeZoneInfo.ConvertTime(s.Sunrise, Athens), TimeZoneInfo.ConvertTime(s.Sunset, Athens));
            }
        }

        return new Forecast(hours, sun);
    }

    internal sealed record PointDto([property: JsonPropertyName("geometry")] GeometryDto? Geometry);

    internal sealed record GeometryDto([property: JsonPropertyName("coordinates")] IReadOnlyList<double>? Coordinates);

    internal sealed record ResponseDto([property: JsonPropertyName("properties")] PropertiesDto? Properties);

    internal sealed record PropertiesDto([property: JsonPropertyName("timeseries")] IReadOnlyList<StepDto>? Timeseries);

    internal sealed record StepDto(
        [property: JsonPropertyName("time")] DateTimeOffset Time,
        [property: JsonPropertyName("data")] DataDto? Data);

    internal sealed record DataDto(
        [property: JsonPropertyName("instant")] InstantDto? Instant,
        [property: JsonPropertyName("next_1_hours")] PeriodDto? Next1Hours,
        [property: JsonPropertyName("next_6_hours")] PeriodDto? Next6Hours);

    internal sealed record InstantDto([property: JsonPropertyName("details")] InstantDetailsDto? Details);

    internal sealed record InstantDetailsDto(
        [property: JsonPropertyName("air_temperature")] double? AirTemperature,
        [property: JsonPropertyName("wind_speed")] double? WindSpeed);

    internal sealed record PeriodDto(
        [property: JsonPropertyName("summary")] SummaryDto? Summary,
        [property: JsonPropertyName("details")] PeriodDetailsDto? Details);

    internal sealed record SummaryDto([property: JsonPropertyName("symbol_code")] string? SymbolCode);

    internal sealed record PeriodDetailsDto([property: JsonPropertyName("precipitation_amount")] double? PrecipitationAmount);
}
