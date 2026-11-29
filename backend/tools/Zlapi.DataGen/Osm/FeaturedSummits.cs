namespace Zlapi.DataGen.Osm;

/// <summary>
/// Curated featured summits (T-202). Each entry is matched to the OSM peak within <see cref="RadiusKm"/> of the
/// approximate position whose name contains one of the (accent-insensitive) hints, preferring the closest
/// elevation. The approximate positions only steer the match; output coordinates always come from OSM.
/// </summary>
internal static class FeaturedSummits
{
    public const double RadiusKm = 8;

    public static readonly IReadOnlyList<Entry> All =
    [
        // Olympus massif
        new("olympus-mytikas", 40.0862, 22.3586, 2918, ["μυτικας"]),
        new("olympus-stefani", 40.0876, 22.3594, 2909, ["στεφανι"]),
        new("olympus-skolio", 40.0821, 22.3498, 2911, ["σκολιο"]),
        new("olympus-skala", 40.0830, 22.3571, 2882, ["σκαλα"]),
        new("olympus-profitis-ilias", 40.0979, 22.3645, 2788, ["προφητης ηλιας"]),
        new("olympus-agios-antonios", 40.0750, 22.3790, 2815, ["αντωνιος"]),

        // Pindus and the north-west
        new("smolikas", 40.0889, 20.9214, 2637, ["σμολικας"]),
        new("grammos-tsouka-petsik", 40.3542, 20.7900, 2520, ["πετσικ", "γραμμος"]),
        new("vasilitsa", 40.0300, 21.0700, 2249, ["βασιλιτσα"]),
        new("tymfi-gamila", 39.9885, 20.8083, 2497, ["γκαμηλα", "γαμηλα"]),
        new("tymfi-astraka", 39.9650, 20.7700, 2436, ["αστρακα"]),
        new("mitsikeli", 39.7317, 20.8317, 1810, ["μιτσικελι"]),
        new("lakmos-peristeri", 39.6800, 21.1300, 2295, ["περιστερι", "λακμος"]),
        new("tzoumerka-kakarditsa", 39.4600, 21.1800, 2429, ["κακαρδιτσα"]),
        new("agrafa-karava", 39.1900, 21.5500, 2184, ["καραβα"], Node: 26864682),
        new("velouchi", 38.9500, 21.8000, 2315, ["βελουχι", "τυμφρηστος"]),
        new("kaliakouda", 38.8100, 21.7800, 2101, ["καλιακουδα"]),

        // Central Greece
        new("vardousia-korakas", 38.7183, 22.1250, 2495, ["κορακας"]),
        new("giona-pyramida", 38.6000, 22.2500, 2510, ["πυραμιδα"]),
        new("oiti-pyrgos", 38.8100, 22.2700, 2152, ["πυργος"]),
        new("parnassos-liakoura", 38.5361, 22.6200, 2457, ["λιακουρα"]),
        new("parnassos-gerontovrachos", 38.5433, 22.6050, 2396, ["γεροντοβραχος"]),
        new("elikonas-paliovouna", 38.3400, 22.8400, 1748, ["παλιοβουνα", "ελικων"]),
        new("dirfys-delfi", 38.6200, 23.8417, 1743, ["δελφι", "διρφυ"]),
        new("ochi", 38.0600, 24.4700, 1398, ["οχη"]),
        new("parnitha-karampola", 38.1700, 23.7200, 1413, ["καραμπολα", "καραβολα"]),
        new("ymittos-evzonas", 37.9500, 23.8200, 1026, ["ευζωνας", "υμηττ"]),
        new("pelion-pourianos-stavros", 39.4383, 23.0367, 1624, ["πουριανος"]),

        // Macedonia and Thrace
        new("kaimaktsalan", 40.9367, 21.8150, 2524, [], Node: 8845716957, El: "Καϊμακτσαλάν", En: "Kaimaktsalan"),
        new("vermio-chamitis", 40.5500, 21.9700, 2065, ["χαμιτη"], Node: 345211143),
        new("pieria-flampouro", 40.2500, 22.0300, 2188, ["φλαμπουρο"], Node: 26864272),
        new("vitsi", 40.6600, 21.3700, 2128, ["βιτσι"]),
        new("tzena", 41.1000, 22.2300, 2182, ["τζενα"]),
        new("falakro-profitis-ilias", 41.2817, 24.0817, 2232, ["προφητης ηλιας", "φαλακρ"]),
        new("pangaio-mati", 40.9200, 24.0800, 1956, ["ματι"], Node: 26864183),
        new("athos", 40.1575, 24.3264, 2033, ["αθως", "αγιον ορος"]),
        new("samothraki-fengari", 40.4500, 25.6000, 1611, ["φεγγαρι", "σαος"]),

        // Peloponnese
        new("chelmos-psili-korfi", 37.9917, 22.2033, 2355, ["αροανια", "psili korifi"], Node: 5855895290),
        new("kyllini-megali-ziria", 37.9100, 22.4061, 2376, ["ζηρεια", "ζηρια"]),
        new("erymanthos-olenos", 37.9700, 21.7900, 2224, ["ωλενος", "ολενος"]),
        new("mainalo-ostrakina", 37.6400, 22.2900, 1981, ["οστρακινα"]),
        new("parnonas-megali-tourla", 37.2700, 22.6150, 1935, ["τουρλα"]),
        new("taygetus-profitis-ilias", 36.9533, 22.3536, 2404, ["προφητης ηλιας", "ταυγετ"]),

        // Crete and the islands
        new("lefka-ori-pachnes", 35.2908, 24.0989, 2453, ["παχνες"]),
        new("psiloritis-timios-stavros", 35.2269, 24.7672, 2456, ["τιμιος σταυρος", "ψηλορειτ"]),
        new("dikti-spathi", 35.1300, 25.4900, 2148, ["σπαθι"]),
        new("ainos-megas-soros", 38.1400, 20.6700, 1628, ["μεγας σωρος", "αινος"]),
        new("pantokrator", 39.7500, 19.8700, 906, ["παντοκρατωρ"]),
        new("attavyros", 36.2000, 27.8600, 1215, ["ατταβυρος"]),
        new("kerkis-vigla", 37.7100, 26.6100, 1434, ["βιγλα", "κερκης"]),
        new("naxos-zas", 37.0200, 25.4900, 1004, ["ζας", "ζευς"]),
    ];

    /// <param name="Node">Pins the OSM node when name matching is ambiguous or the position guess is far off.</param>
    /// <param name="El">Overrides the Greek name (e.g. when OSM only has a non-Greek name on a border summit).</param>
    /// <param name="En">Overrides the English name.</param>
    internal sealed record Entry(
        string Id, double Lat, double Lon, int ApproxEleM, string[] Hints, long? Node = null, string? El = null, string? En = null);
}
