using Zlapi.Domain.Geo;

namespace Zlapi.Domain.Tests;

public sealed class ProjectionGoldenTests
{
    // Reference values computed with PROJ 9.3.0 (pyproj 3.6.1):
    //   Transformer.from_crs("EPSG:4326", "EPSG:2100", always_xy=True)      (EGSA87, TOWGS84 -199.87,74.79,246.62)
    //   Transformer.from_crs("EPSG:4326", "EPSG:326{34|35}", always_xy=True) (UTM)
    // lat, lon, egsaX, egsaY, utmZone, utmE, utmN
    public static TheoryData<double, double, double, double, int, double, double> Points => new()
    {
        { 40.08391, 22.36270, 360258.01, 4438068.32, 34, 616179.05, 4437960.18 },
        { 40.08571, 22.35861, 359912.98, 4438274.55, 34, 615827.29, 4438154.64 },
        { 37.97150, 23.72640, 475819.66, 4202400.27, 34, 739485.41, 4206160.14 },
        { 35.27880, 24.93260, 584663.57, 3904071.19, 35, 311974.75, 3905921.35 },
        { 39.98110, 20.81360, 227758.81, 4430236.74, 34, 484084.56, 4425676.14 },
        { 41.20000, 26.00000, 667549.87, 4562601.91, 35, 416152.63, 4561441.34 },
        { 38.24670, 21.73500, 301644.31, 4235325.53, 34, 564314.68, 4233442.85 },
    };

    [Theory]
    [MemberData(nameof(Points))]
    public void Egsa87_MatchesProj(double lat, double lon, double x, double y, int zone, double e, double n)
    {
        var g = Projections.ToGrid(new GeoPoint(lat, lon));
        g.X.ShouldBe(x, 0.5);
        g.Y.ShouldBe(y, 0.5);

        var (z, ue, un) = Projections.ToUtm(new GeoPoint(lat, lon));
        z.ShouldBe(zone);
        ue.ShouldBe(e, 0.5);
        un.ShouldBe(n, 0.5);
    }

    [Theory]
    [MemberData(nameof(Points))]
    public void Egsa87_RoundTrips(double lat, double lon, double x, double y, int zone, double e, double n)
    {
        _ = (x, y, zone, e, n);
        var back = Projections.ToGeo(Projections.ToGrid(new GeoPoint(lat, lon)));
        back.Lat.ShouldBe(lat, 1e-7);
        back.Lon.ShouldBe(lon, 1e-7);
    }
}

public sealed class CoordinateFormatTests
{
    [Fact]
    public void Format_PlanExample()
    {
        var f = CoordinateFormats.Format(new GeoPoint(40.08391, 22.36270));

        f.Decimal.ShouldBe("40.08391, 22.36270");
        f.Dms.ShouldBe("40°05′02″N 22°21′46″E");
        f.EgsaText.ShouldBe("X 360 258 · Y 4 438 068");
        f.UtmZone.ShouldBe("34N");
        f.UtmText.ShouldBe("34N 616 179 E 4 437 960 N");
    }

    [Theory]
    [InlineData(40.0 + (59.5 / 3600), 22.0, "40°00′60″N", "40°01′00″N")] // 59.5″ rounds up and carries into minutes
    [InlineData(39.0 + (59.0 / 60) + (59.6 / 3600), 22.0, "", "40°00′00″N")] // carries into degrees
    [InlineData(37.5, 23.25, "", "37°30′00″N")]
    public void Dms_RoundsToNearestSecondWithCarry(double lat, double lon, string notExpected, string expectedLat)
    {
        var dms = CoordinateFormats.Dms(new GeoPoint(lat, lon));
        dms.ShouldStartWith(expectedLat);
        if (notExpected.Length > 0)
        {
            dms.ShouldNotContain(notExpected);
        }
    }

    [Theory]
    [InlineData(0, "0")]
    [InlineData(999, "999")]
    [InlineData(1000, "1 000")]
    [InlineData(4438068, "4 438 068")]
    [InlineData(-12345, "-12 345")]
    public void Group_SplitsThousands(double v, string expected) => CoordinateFormats.Group(v).ShouldBe(expected);
}

public sealed class SphericalTests
{
    [Fact]
    public void Haversine_AthensToThessaloniki_IsAbout300Km()
    {
        var d = Spherical.HaversineKm(new GeoPoint(37.9838, 23.7275), new GeoPoint(40.6401, 22.9444));
        d.ShouldBe(302.6, 1.0);
    }

    [Theory]
    [InlineData(40, 22, 41, 22, 0)]
    [InlineData(40, 22, 40, 23, 89.7)]
    [InlineData(40, 22, 39, 22, 180)]
    [InlineData(40, 22, 40, 21, 270.3)]
    public void InitialBearing_CardinalDirections(double lat1, double lon1, double lat2, double lon2, double expected) =>
        Spherical.InitialBearingDeg(new GeoPoint(lat1, lon1), new GeoPoint(lat2, lon2)).ShouldBe(expected, 0.5);

    [Theory]
    [InlineData(40.0, 22.0, true)]
    [InlineData(34.69, 25.0, false)]
    [InlineData(38.0, 29.71, false)]
    [InlineData(double.NaN, 22.0, false)]
    public void GreeceBounds_Contains(double lat, double lon, bool expected) =>
        GreeceBounds.Contains(new GeoPoint(lat, lon)).ShouldBe(expected);
}

public sealed class PolylineTests
{
    [Fact]
    public void Encode_GoogleReferenceExample()
    {
        var pts = new List<GeoPoint> { new(38.5, -120.2), new(40.7, -120.95), new(43.252, -126.453) };
        Polyline.Encode(pts).ShouldBe("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
    }

    [Fact]
    public void Decode_RoundTrips()
    {
        var pts = new List<GeoPoint> { new(40.08571, 22.35861), new(40.09001, 22.40012), new(40.1, 22.43) };
        Polyline.TryDecode(Polyline.Encode(pts), out var back).ShouldBeTrue();
        back.Count.ShouldBe(3);
        back[1].Lat.ShouldBe(40.09001, 1e-9);
        back[1].Lon.ShouldBe(22.40012, 1e-9);
    }

    [Theory]
    [InlineData("")]
    [InlineData("_p~iF~ps|U_ulL")] // odd number of values
    [InlineData("\u0001\u0002")] // invalid characters
    public void Decode_RejectsMalformed(string s) => Polyline.TryDecode(s, out _).ShouldBeFalse();
}

public sealed class SensitiveGridTests
{
    [Fact]
    public void CellFor_UsesFloorOnTheGreekGrid()
    {
        var cell = SensitiveGrid.CellFor(new GeoPoint(40.08391, 22.36270), 5);

        // X 360 258 / 5000 = 72.05 → 72; Y 4 438 068 / 5000 = 887.6 → 887
        cell.Id.ShouldBe("E72N887");
        cell.SizeKm.ShouldBe(5);
        cell.Ring.Count.ShouldBe(5);
        cell.Ring[0].ShouldBe(cell.Ring[^1]);
    }

    [Fact]
    public void CellFor_RejectsCellsSmallerThan5Km() =>
        Should.Throw<ArgumentOutOfRangeException>(() => SensitiveGrid.CellFor(new GeoPoint(40, 22), 4));

    [Fact]
    public void TryParseId_RoundTrips()
    {
        SensitiveGrid.TryParseId("E72N887", 5, out var cell).ShouldBeTrue();
        cell!.CellX.ShouldBe(72);
        cell.CellY.ShouldBe(887);
        SensitiveGrid.TryParseId("X1N2", 5, out _).ShouldBeFalse();
        SensitiveGrid.TryParseId("E1", 5, out _).ShouldBeFalse();
    }

    /// <summary>§11.6 property test: for 10,000 random points every returned coordinate is a cell corner.</summary>
    [Fact]
    public void Property_EveryCoordinateIsACellCorner_NeverTheInputPoint()
    {
        var rng = new Random(20261129);
        for (var i = 0; i < 10_000; i++)
        {
            var p = new GeoPoint(34.8 + (rng.NextDouble() * 6.9), 19.4 + (rng.NextDouble() * 10.2));
            var cell = SensitiveGrid.CellFor(p, 5);

            foreach (var corner in cell.Ring)
            {
                var g = Projections.ToGrid(corner);
                (g.X / 5000).ShouldBe(Math.Round(g.X / 5000), 0.001);
                (g.Y / 5000).ShouldBe(Math.Round(g.Y / 5000), 0.001);
                (Math.Abs(corner.Lat - p.Lat) < 1e-6 && Math.Abs(corner.Lon - p.Lon) < 1e-6).ShouldBeFalse();
            }

            var c = cell.Center;
            Spherical.HaversineKm(c, p).ShouldBeLessThan(3.6); // ≤ half-diagonal of a 5 km cell
        }
    }
}
