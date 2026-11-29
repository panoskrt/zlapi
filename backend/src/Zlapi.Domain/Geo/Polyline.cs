using System.Text;

namespace Zlapi.Domain.Geo;

/// <summary>Google encoded polyline algorithm, precision 5 (§11.1).</summary>
public static class Polyline
{
    private const double Factor = 1e5;

    public static string Encode(IReadOnlyList<GeoPoint> points)
    {
        ArgumentNullException.ThrowIfNull(points);
        var sb = new StringBuilder(points.Count * 6);
        long prevLat = 0, prevLon = 0;
        foreach (var p in points)
        {
            var lat = (long)Math.Round(p.Lat * Factor, MidpointRounding.AwayFromZero);
            var lon = (long)Math.Round(p.Lon * Factor, MidpointRounding.AwayFromZero);
            EncodeValue(sb, lat - prevLat);
            EncodeValue(sb, lon - prevLon);
            prevLat = lat;
            prevLon = lon;
        }

        return sb.ToString();
    }

    /// <summary>Decodes a polyline. Returns <c>false</c> for malformed input.</summary>
    public static bool TryDecode(string encoded, out List<GeoPoint> points)
    {
        points = [];
        if (string.IsNullOrEmpty(encoded))
        {
            return false;
        }

        int index = 0;
        long lat = 0, lon = 0;
        while (index < encoded.Length)
        {
            if (!TryDecodeValue(encoded, ref index, out var dLat) || !TryDecodeValue(encoded, ref index, out var dLon))
            {
                points = [];
                return false;
            }

            lat += dLat;
            lon += dLon;
            points.Add(new GeoPoint(lat / Factor, lon / Factor));
        }

        return true;
    }

    private static void EncodeValue(StringBuilder sb, long value)
    {
        var v = value < 0 ? ~(value << 1) : value << 1;
        while (v >= 0x20)
        {
            sb.Append((char)((0x20 | (v & 0x1f)) + 63));
            v >>= 5;
        }

        sb.Append((char)(v + 63));
    }

    private static bool TryDecodeValue(string s, ref int index, out long value)
    {
        long result = 0;
        int shift = 0;
        while (true)
        {
            if (index >= s.Length || shift > 60)
            {
                value = 0;
                return false;
            }

            var b = s[index++] - 63;
            if (b is < 0 or > 63)
            {
                value = 0;
                return false;
            }

            result |= (long)(b & 0x1f) << shift;
            shift += 5;
            if (b < 0x20)
            {
                break;
            }
        }

        value = (result & 1) != 0 ? ~(result >> 1) : result >> 1;
        return true;
    }
}
