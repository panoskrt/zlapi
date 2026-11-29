namespace Zlapi.DataGen.Fixtures;

/// <summary>
/// The 10 reference routes (T-106). Each route is the shortest path, over the ways of the given OSM hiking-route
/// relation(s) (plus, optionally, every path/footway/steps way in a small bbox), between the OSM nodes nearest to
/// <see cref="Spec.From"/> and <see cref="Spec.To"/>. Endpoints are OSM place/peak/parking nodes.
/// </summary>
internal static class RouteSpecs
{
    public static readonly IReadOnlyList<Spec> All =
    [
        // Prionia = OSM parking way 41669232 "Prionia" / locality node 3156263382 (ele 1080); E4 via Refuge A (way 306544009)
        // towards Skala, then the summit paths (Kakoskala) to Mytikas.
        new("olympus-prionia-mytikas.gpx", "Olympus: Prionia – Mytikas", [2376427], [40.07, 22.345, 40.10, 22.415],
            (40.0841521, 22.4069877), (40.086239, 22.358553), Via: [(40.0800169, 22.3729521)]),
        new("vikos-gorge-monodendri-vikos.gpx", "Vikos gorge: Monodendri – Vikos", [15790847], null,
            (39.8822, 20.7487), (39.9503, 20.7070)),
        new("tymfi-astraka-refuge-gamila.gpx", "Tymfi: Astraka refuge – Gamila", [6944381], null,
            (39.9788, 20.7688), (39.9885, 20.8083)),
        // The relation continues past the summit down the east side; stop at the summit node.
        new("taygetus-pigadia-profitis-ilias.gpx", "Taygetus: Pigadia – Profitis Ilias", [7391869], null,
            (36.9198, 22.3592), (36.9530592, 22.3503405)),
        new("e4-diakopto-kalavryta.gpx", "E4: Diakopto – Kalavryta", [2940581], null,
            (38.19002, 22.19587), (38.03339, 22.11039)),
        new("e4-karpenisi-krikello.gpx", "E4: Karpenisi – Krikello", [2376427], null,
            (38.91524, 21.79435), (38.79710, 21.85145)),
        new("e4-artotina-athanasios-diakos.gpx", "E4: Artotina – Athanasios Diakos", [2376427], null,
            (38.69937, 22.03501), (38.69903, 22.17672)),
        new("e4-agoriani-delfoi.gpx", "E4: Agoriani – Delphi", [2376427], null,
            (38.59636, 22.49426), (38.47974, 22.49401)),
        new("e4-paleochora-sougia.gpx", "E4: Paleochora – Sougia", [1920350], null,
            (35.23056, 23.68218), (35.24927, 23.81110)),
        new("e4-agia-roumeli-loutro.gpx", "E4: Agia Roumeli – Loutro", [1920350], null,
            (35.23029, 23.96085), (35.19919, 24.07828)),
    ];

    /// <param name="ExtraPathsBbox">Optional [south, west, north, east] box whose path/footway/steps ways join the graph.</param>
    /// <param name="Via">Optional intermediate points the route must pass (keeps it on the classic line).</param>
    internal sealed record Spec(
        string File,
        string Name,
        long[] Relations,
        double[]? ExtraPathsBbox,
        (double Lat, double Lon) From,
        (double Lat, double Lon) To,
        (double Lat, double Lon)[]? Via = null);
}
