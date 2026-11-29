// Zlapi.DataGen — rebuilds the versioned reference files in /data (PLAN.md §6 `make data`).
// Commands are added by their tasks: `osm` (T-005), `climatology` (T-202), `gbif-taxa` (T-402).

var commands = new Dictionary<string, string>(StringComparer.Ordinal)
{
    ["osm"] = "T-005",
    ["climatology"] = "T-202",
    ["gbif-taxa"] = "T-402",
};

if (args.Length == 0 || !commands.TryGetValue(args[0], out var task))
{
    Console.Error.WriteLine("usage: Zlapi.DataGen <" + string.Join('|', commands.Keys) + ">");
    return 2;
}

Console.WriteLine($"TODO {task}: '{args[0]}' is not implemented yet.");
return 0;
