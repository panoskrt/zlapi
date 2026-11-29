using System.Text.Json;
using Zlapi.Integrations.MetNorway;

namespace Zlapi.Bff.IntegrationTests;

public sealed class MetNorwayClientTests
{
    private const string Body = """
        {"properties":{"timeseries":[
          {"time":"2026-11-30T06:00:00Z","data":{
            "instant":{"details":{"air_temperature":-6.5,"wind_speed":10.0}},
            "next_1_hours":{"summary":{"symbol_code":"heavysnowshowersandthunder_day"},"details":{"precipitation_amount":2.4}}}},
          {"time":"2026-11-30T07:00:00Z","data":{
            "instant":{"details":{"air_temperature":-5.0,"wind_speed":5.0}},
            "next_1_hours":{"summary":{"symbol_code":"cloudy"},"details":{"precipitation_amount":0.0}}}},
          {"time":"2026-12-05T12:00:00Z","data":{
            "instant":{"details":{"air_temperature":2.0,"wind_speed":3.0}},
            "next_6_hours":{"summary":{"symbol_code":"rain"},"details":{"precipitation_amount":6.0}}}},
          {"time":"2026-12-09T00:00:00Z","data":{"instant":{"details":{"wind_speed":3.0}}}}
        ]}}
        """;

    private static IReadOnlyList<Domain.Weather.HourlyWeather> Hours()
    {
        var dto = JsonSerializer.Deserialize<MetNorwayClient.ResponseDto>(Body)!;
        return MetNorwayClient.Map(dto, 40.0857, 22.3586, 2918).Hours;
    }

    [Fact]
    public void Maps_UtcSteps_ToAthensLocalTime_AndWindToKmh()
    {
        var h = Hours()[0];

        h.Time.ShouldBe(new DateTimeOffset(2026, 11, 30, 8, 0, 0, TimeSpan.FromHours(2)));
        h.TempC.ShouldBe(-6.5);
        h.Wind10mKmh.ShouldBe(36.0);
        h.PrecipMm.ShouldBe(2.4);
    }

    [Fact]
    public void ThunderSymbol_IsConservativeStorm_OtherHoursLeaveStormUnknown()
    {
        var hours = Hours();

        hours[0].WeatherCode.ShouldBe(MetNorwayClient.ThunderCode);
        hours[0].PrecipProbabilityPct.ShouldBe(100);
        hours[1].WeatherCode.ShouldBeNull();
        hours[1].PrecipProbabilityPct.ShouldBeNull();
        hours.ShouldAllBe(h => h.CapeJkg == null && h.Gust10mKmh == null && h.VisibilityM == null);
    }

    [Fact]
    public void FreezingLevel_IsDerivedFromSummitTemperature()
    {
        // −6.5 °C at 2918 m → 1 km lower at 6.5 °C/km.
        Hours()[0].FreezingLevelM.ShouldBe(1918);
    }

    [Fact]
    public void SixHourSteps_SpreadPrecipitationPerHour_AndStepsWithoutTemperatureAreSkipped()
    {
        var hours = Hours();

        hours.Count.ShouldBe(3);
        hours[2].Time.ShouldBe(new DateTimeOffset(2026, 12, 5, 14, 0, 0, TimeSpan.FromHours(2)));
        hours[2].PrecipMm.ShouldBe(1.0);
    }

    [Fact]
    public void SunTimes_AreComputedForEachForecastDay()
    {
        var dto = JsonSerializer.Deserialize<MetNorwayClient.ResponseDto>(Body)!;
        var sun = MetNorwayClient.Map(dto, 40.0857, 22.3586, 2918).Sun;

        sun.Keys.ShouldBe([new DateOnly(2026, 11, 30), new DateOnly(2026, 12, 5)], ignoreOrder: true);
        var (rise, set) = sun[new DateOnly(2026, 11, 30)];
        rise.Hour.ShouldBe(7);
        set.Hour.ShouldBe(17);
    }

    [Fact]
    public async Task NotConfigured_ThrowsHttpRequestException()
    {
        using var http = new HttpClient();
        var client = new MetNorwayClient(http);

        await Should.ThrowAsync<HttpRequestException>(() => client.GetForecastAsync(40, 22, 2000, TestContext.Current.CancellationToken));
    }
}
