namespace Zlapi.Domain.Geo;

/// <summary>A generalized cell on the EPSG:2100 grid (D-10, §11.6). Corners are WGS84, ring closed, [lon, lat] order.</summary>
public sealed record GridCell(string Id, int SizeKm, int CellX, int CellY, IReadOnlyList<GeoPoint> Ring)
{
    public GeoPoint Center => Projections.ToGeo(new GridPoint((CellX + 0.5) * SizeKm * 1000.0, (CellY + 0.5) * SizeKm * 1000.0));
}

/// <summary>Generalizes points to ≥5 km cells. Responses are keyed by cell, never by point.</summary>
public static class SensitiveGrid
{
    public static GridCell CellFor(GeoPoint point, int sizeKm)
    {
        if (sizeKm < 5)
        {
            throw new ArgumentOutOfRangeException(nameof(sizeKm), sizeKm, "Cells must be at least 5 km (D-10).");
        }

        var size = sizeKm * 1000.0;
        var g = Projections.ToGrid(point);
        var cx = (int)Math.Floor(g.X / size);
        var cy = (int)Math.Floor(g.Y / size);
        return FromIndex(cx, cy, sizeKm);
    }

    public static GridCell FromIndex(int cellX, int cellY, int sizeKm)
    {
        var size = sizeKm * 1000.0;
        GridPoint[] corners =
        [
            new(cellX * size, cellY * size),
            new((cellX + 1) * size, cellY * size),
            new((cellX + 1) * size, (cellY + 1) * size),
            new(cellX * size, (cellY + 1) * size),
        ];
        var ring = corners.Select(Projections.ToGeo).Select(Round).ToList();
        ring.Add(ring[0]);
        return new GridCell($"E{cellX}N{cellY}", sizeKm, cellX, cellY, ring);
    }

    /// <summary>The cell and its eight neighbours as one closed WGS84 ring (3 × 3 cells), for area queries.</summary>
    public static IReadOnlyList<GeoPoint> Neighbourhood(GridCell cell)
    {
        ArgumentNullException.ThrowIfNull(cell);
        var size = cell.SizeKm * 1000.0;
        GridPoint[] corners =
        [
            new((cell.CellX - 1) * size, (cell.CellY - 1) * size),
            new((cell.CellX + 2) * size, (cell.CellY - 1) * size),
            new((cell.CellX + 2) * size, (cell.CellY + 2) * size),
            new((cell.CellX - 1) * size, (cell.CellY + 2) * size),
        ];
        var ring = corners.Select(Projections.ToGeo).Select(Round).ToList();
        ring.Add(ring[0]);
        return ring;
    }

    /// <summary>Parses a cell id like <c>E76N887</c>.</summary>
    public static bool TryParseId(string id, int sizeKm, out GridCell? cell)
    {
        cell = null;
        if (string.IsNullOrEmpty(id) || id[0] != 'E')
        {
            return false;
        }

        var n = id.IndexOf('N', StringComparison.Ordinal);
        if (n < 2
            || !int.TryParse(id.AsSpan(1, n - 1), System.Globalization.CultureInfo.InvariantCulture, out var x)
            || !int.TryParse(id.AsSpan(n + 1), System.Globalization.CultureInfo.InvariantCulture, out var y))
        {
            return false;
        }

        cell = FromIndex(x, y, sizeKm);
        return true;
    }

    private static GeoPoint Round(GeoPoint p) => new(Math.Round(p.Lat, 6), Math.Round(p.Lon, 6));
}
