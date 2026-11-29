// Zlapi.DataGen: rebuilds the versioned reference files in /data and /fixtures (PLAN.md §6 `make data`).
// Network use is expected (Overpass, Open-Meteo, GBIF); responses are cached under .cache/ for cheap reruns.
using Zlapi.DataGen;
using Zlapi.DataGen.Fixtures;
using Zlapi.DataGen.Gbif;
using Zlapi.DataGen.Infra;
using Zlapi.DataGen.Osm;
using Zlapi.DataGen.Validation;
using Zlapi.DataGen.Weather;

string[] order = ["osm", "gbif-taxa", "climatology", "fixtures", "validate"];
var command = args.FirstOrDefault(a => !a.StartsWith("--", StringComparison.Ordinal));
Http.Refresh = args.Contains("--refresh");

if (command is null || (command != "all" && !order.Contains(command)))
{
    Console.Error.WriteLine("usage: Zlapi.DataGen <osm|climatology|gbif-taxa|fixtures|validate|all> [--refresh] [--offline-meteo] [--om-budget=N] [--plan] [--strict]");
    return 2;
}

using var cts = new CancellationTokenSource();
Console.CancelKeyPress += (_, e) =>
{
    e.Cancel = true;
    cts.Cancel();
};

using var http = new Http();
if (args.FirstOrDefault(a => a.StartsWith("--om-budget=", StringComparison.Ordinal)) is { } budgetArg)
{
    if (!double.TryParse(budgetArg["--om-budget=".Length..], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var budget) || budget < 0)
    {
        Console.Error.WriteLine("--om-budget=N needs a non-negative number of weighted Open-Meteo calls");
        return 2;
    }

    http.OpenMeteoBudget = budget;
}

Console.WriteLine(string.Create(System.Globalization.CultureInfo.InvariantCulture, $"Open-Meteo budget for this run: {http.OpenMeteoBudget:0} weighted calls (free tier: 10,000/day per IP)"));

if (args.Contains("--offline-meteo"))
{
    http.OpenMeteoBlocked = "--offline-meteo: Open-Meteo not called, cached data only";
}

try
{
    foreach (var step in command == "all" ? order : [command])
    {
        Console.WriteLine($"== {step}");
        switch (step)
        {
            case "osm":
                await new OsmCommand(http).RunAsync(args.Contains("--plan"), cts.Token);
                break;
            case "gbif-taxa":
                await new GbifTaxaCommand(http).RunAsync(cts.Token);
                break;
            case "climatology":
                await new ClimatologyCommand(http).RunAsync(cts.Token);
                break;
            case "fixtures":
                await new FixturesCommand(http).RunAsync(cts.Token);
                break;
            case "validate":
                if (!ValidateCommand.Run(strict: args.Contains("--strict")) && http.OpenMeteoBlocked is null)
                {
                    return 1;
                }

                break;
        }
    }
}
catch (QuotaExhaustedException ex)
{
    http.OpenMeteoBlocked ??= ex.Message;
}

if (http.OpenMeteoBlocked is not null)
{
    Console.Error.WriteLine(
        $"Open-Meteo rate limit hit ({http.OpenMeteoBlocked}). Files marked INCOMPLETE above lack DEM data. " +
        "Progress is cached under backend/tools/Zlapi.DataGen/.cache/; rerun the same command after the quota resets.");
    return 3;
}

return 0;
