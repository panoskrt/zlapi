using System.Text.Json.Nodes;
using Zlapi.DataGen.Infra;

namespace Zlapi.DataGen.Gbif;

/// <summary>
/// T-402 <c>gbif-taxa</c>: resolves <c>gbifTaxonKey</c> for every species in <c>data/species.json</c> through the GBIF
/// species-match API (never typed from memory). EXACT matches are accepted; a HIGHERRANK match is accepted only when
/// it falls back to the parent species of a requested subspecies (e.g. kri-kri → Capra aegagrus). Anything else stays null.
/// </summary>
internal sealed class GbifTaxaCommand(Http http)
{
    public async Task RunAsync(CancellationToken ct)
    {
        var path = Path.Combine(Repo.Data, "species.json");
        var doc = JsonOut.ReadFile(path);
        foreach (var species in doc["species"]!.AsArray())
        {
            var name = species!["scientificName"]!.GetValue<string>();
            var url = "https://api.gbif.org/v1/species/match?name=" + Uri.EscapeDataString(name);
            var match = JsonNode.Parse(await http.GetJsonAsync(url, "gbif", null, ct).ConfigureAwait(false))!;
            var matchType = match["matchType"]?.GetValue<string>();
            var key = match["usageKey"]?.GetValue<long>();
            var status = match["status"]?.GetValue<string>();
            var canonical = match["canonicalName"]?.GetValue<string>();
            var parentSpecies = matchType == "HIGHERRANK" && match["rank"]?.GetValue<string>() == "SPECIES"
                && canonical is not null && name.StartsWith(canonical + " ", StringComparison.Ordinal);
            var accepted = key is not null && (matchType == "EXACT" || parentSpecies);
            species["gbifTaxonKey"] = accepted ? key : null;
            Console.WriteLine($"  {name,-34} {matchType,-6} {status,-9} rank={match["rank"]} key={(accepted ? key : "null")} ({match["scientificName"]})");
        }

        JsonOut.WriteFile(path, doc);
        Manifest.Update(null);
    }
}
