using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Zlapi.Domain.Geo;

namespace Zlapi.Bff.IntegrationTests.Infrastructure;

public static class Api
{
    /// <summary>Strict reader: unknown members fail, required members must be present (contract check).</summary>
    public static readonly JsonSerializerOptions Strict = new(JsonSerializerDefaults.Web)
    {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        RespectRequiredConstructorParameters = true,
        RespectNullableAnnotations = true,
    };

    public static CancellationToken Ct => TestContext.Current.CancellationToken;

    /// <summary>Prionia → Mytikas, straight line with a point every ~25 m (≈ 6.8 km).</summary>
    public static string PrioniaToMytikas()
    {
        var a = new GeoPoint(40.0919, 22.4369);
        var b = new GeoPoint(40.08571, 22.35861);
        var pts = Enumerable.Range(0, 275).Select(i => new GeoPoint(a.Lat + ((b.Lat - a.Lat) * i / 274.0), a.Lon + ((b.Lon - a.Lon) * i / 274.0))).ToList();
        return Polyline.Encode(pts);
    }

    public static async Task<T> ReadStrict<T>(this HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(Strict, Ct))!;

    public static async Task<JsonElement> Json(this HttpResponseMessage response)
    {
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(Ct));
        return doc.RootElement.Clone();
    }

    public static async Task<string> ProblemCode(this HttpResponseMessage response)
    {
        response.Content.Headers.ContentType?.MediaType.ShouldBe("application/problem+json");
        return (await response.Json()).GetProperty("code").GetString()!;
    }

    public static Uri U(string relative) => new(relative, UriKind.Relative);
}
