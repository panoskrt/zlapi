using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Zlapi.Domain.Geo;
using Zlapi.Domain.Weather;

namespace Zlapi.Integrations.OpenMeteo;

/// <summary>Hourly forecast at the requested elevation plus daily sun times (local dates, Europe/Athens).</summary>
public sealed record Forecast(IReadOnlyList<HourlyWeather> Hours, IReadOnlyDictionary<DateOnly, (DateTimeOffset Sunrise, DateTimeOffset Sunset)> Sun);

/// <summary>Open-Meteo forecast and elevation APIs (§12.2).</summary>
public sealed class OpenMeteoClient(HttpClient http)
{
    public const int ElevationBatch = 100;

    private const string Hourly =
        "temperature_2m,wind_speed_10m,wind_gusts_10m,precipitation,precipitation_probability,weather_code,cape," +
        "freezing_level_height,visibility,wind_speed_700hPa,wind_speed_750hPa,geopotential_height_700hPa,geopotential_height_750hPa";

    private static readonly TimeZoneInfo Athens = TimeZoneInfo.FindSystemTimeZoneById("Europe/Athens");

    /// <summary>16-day forecast downscaled to <paramref name="elevationM"/> (no extra lapse-rate correction, §11.4).</summary>
    public async Task<Forecast> GetForecastAsync(double lat, double lon, double elevationM, CancellationToken ct)
    {
        var url = string.Create(
            CultureInfo.InvariantCulture,
            $"forecast?latitude={lat:F5}&longitude={lon:F5}&elevation={elevationM:F0}&hourly={Hourly}&daily=sunrise,sunset&timezone=Europe%2FAthens&forecast_days=16");
        var dto = await http.GetFromJsonAsync<ForecastDto>(url, ct).ConfigureAwait(false)
                  ?? throw new HttpRequestException("Empty Open-Meteo forecast response.");
        return Map(dto);
    }

    /// <summary>DEM elevations in metres, one per point, in batches of 100.</summary>
    public async Task<IReadOnlyList<double>> GetElevationsAsync(IReadOnlyList<GeoPoint> points, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(points);
        var result = new double[points.Count];
        for (var start = 0; start < points.Count; start += ElevationBatch)
        {
            var batch = points.Skip(start).Take(ElevationBatch).ToList();
            var lat = string.Join(',', batch.Select(p => p.Lat.ToString("F5", CultureInfo.InvariantCulture)));
            var lon = string.Join(',', batch.Select(p => p.Lon.ToString("F5", CultureInfo.InvariantCulture)));
            var dto = await http.GetFromJsonAsync<ElevationDto>($"elevation?latitude={lat}&longitude={lon}", ct).ConfigureAwait(false);
            if (dto?.Elevation is not { } e || e.Count != batch.Count)
            {
                throw new HttpRequestException("Open-Meteo elevation returned an unexpected number of values.");
            }

            for (var i = 0; i < e.Count; i++)
            {
                result[start + i] = e[i] ?? throw new HttpRequestException("Open-Meteo elevation returned a null value.");
            }
        }

        return result;
    }

    internal static Forecast Map(ForecastDto dto)
    {
        var h = dto.Hourly ?? throw new HttpRequestException("Open-Meteo forecast has no hourly block.");
        var hours = new List<HourlyWeather>(h.Time.Count);
        for (var i = 0; i < h.Time.Count; i++)
        {
            hours.Add(new HourlyWeather(
                Local(h.Time[i]),
                At(h.Temperature2m, i),
                At(h.WindSpeed10m, i),
                At(h.WindGusts10m, i),
                At(h.Precipitation, i),
                At(h.PrecipitationProbability, i),
                At(h.WeatherCode, i) is { } code ? (int)code : null,
                At(h.Cape, i),
                At(h.FreezingLevelHeight, i),
                At(h.Visibility, i),
                At(h.WindSpeed700, i),
                At(h.WindSpeed750, i),
                At(h.Gph700, i),
                At(h.Gph750, i)));
        }

        var sun = new Dictionary<DateOnly, (DateTimeOffset, DateTimeOffset)>();
        if (dto.Daily is { } d)
        {
            for (var i = 0; i < d.Time.Count && i < d.Sunrise.Count && i < d.Sunset.Count; i++)
            {
                if (DateOnly.TryParse(d.Time[i], CultureInfo.InvariantCulture, out var day) && d.Sunrise[i] is { } sr && d.Sunset[i] is { } ss)
                {
                    sun[day] = (Local(sr), Local(ss));
                }
            }
        }

        return new Forecast(hours, sun);
    }

    /// <summary>Open-Meteo returns local wall-clock times; attach the Europe/Athens offset valid at that time.</summary>
    internal static DateTimeOffset Local(string isoLocal)
    {
        var wall = DateTime.Parse(isoLocal, CultureInfo.InvariantCulture, DateTimeStyles.None);
        return new DateTimeOffset(wall, Athens.GetUtcOffset(wall));
    }

    private static double? At(IReadOnlyList<double?>? values, int i) => values is not null && i < values.Count ? values[i] : null;

    internal sealed record ForecastDto(
        [property: JsonPropertyName("hourly")] HourlyDto? Hourly,
        [property: JsonPropertyName("daily")] DailyDto? Daily);

    internal sealed record HourlyDto(
        [property: JsonPropertyName("time")] IReadOnlyList<string> Time,
        [property: JsonPropertyName("temperature_2m")] IReadOnlyList<double?>? Temperature2m,
        [property: JsonPropertyName("wind_speed_10m")] IReadOnlyList<double?>? WindSpeed10m,
        [property: JsonPropertyName("wind_gusts_10m")] IReadOnlyList<double?>? WindGusts10m,
        [property: JsonPropertyName("precipitation")] IReadOnlyList<double?>? Precipitation,
        [property: JsonPropertyName("precipitation_probability")] IReadOnlyList<double?>? PrecipitationProbability,
        [property: JsonPropertyName("weather_code")] IReadOnlyList<double?>? WeatherCode,
        [property: JsonPropertyName("cape")] IReadOnlyList<double?>? Cape,
        [property: JsonPropertyName("freezing_level_height")] IReadOnlyList<double?>? FreezingLevelHeight,
        [property: JsonPropertyName("visibility")] IReadOnlyList<double?>? Visibility,
        [property: JsonPropertyName("wind_speed_700hPa")] IReadOnlyList<double?>? WindSpeed700,
        [property: JsonPropertyName("wind_speed_750hPa")] IReadOnlyList<double?>? WindSpeed750,
        [property: JsonPropertyName("geopotential_height_700hPa")] IReadOnlyList<double?>? Gph700,
        [property: JsonPropertyName("geopotential_height_750hPa")] IReadOnlyList<double?>? Gph750);

    internal sealed record DailyDto(
        [property: JsonPropertyName("time")] IReadOnlyList<string> Time,
        [property: JsonPropertyName("sunrise")] IReadOnlyList<string?> Sunrise,
        [property: JsonPropertyName("sunset")] IReadOnlyList<string?> Sunset);

    internal sealed record ElevationDto([property: JsonPropertyName("elevation")] IReadOnlyList<double?>? Elevation);
}
