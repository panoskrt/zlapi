using Zlapi.Domain.Geo;

namespace Zlapi.Domain.Tests;

public sealed class SensitiveGridTests
{
    [Fact]
    public void CellIsAtLeastFiveByFiveKilometresAndContainsOnlyCellVertices()
    {
        var cell = SensitiveGrid.Generalize(new GeoPoint(40.08391, 22.36270));

        Assert.True(cell.Id.StartsWith('E'));
        Assert.True(cell.Id.Contains('N'));
        Assert.Equal(5, cell.SizeKm);
        Assert.Equal(5, cell.Polygon.Count);
        Assert.Equal(cell.Polygon[0], cell.Polygon[^1]);
        Assert.All(cell.Polygon, corner => corner.Validate());
    }

    [Fact]
    public void RandomRoutePointsGeneralizeToValidCellsWithoutEchoingInput()
    {
        var random = new Random(2100);
        for (var index = 0; index < 10_000; index++)
        {
            var point = new GeoPoint(
                34.7 + random.NextDouble() * (41.8 - 34.7),
                19.3 + random.NextDouble() * (29.7 - 19.3));
            var cell = SensitiveGrid.Generalize(point);

            Assert.Equal(5, cell.SizeKm);
            Assert.Equal(5, cell.Polygon.Count);
            Assert.DoesNotContain(point, cell.Polygon);
        }
    }
}
