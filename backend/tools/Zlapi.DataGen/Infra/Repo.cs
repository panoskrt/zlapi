namespace Zlapi.DataGen.Infra;

/// <summary>Locates the repository root and the well-known output folders.</summary>
internal static class Repo
{
    private static readonly Lazy<string> RootLazy = new(FindRoot);

    public static string Root => RootLazy.Value;

    public static string Data => Path.Combine(Root, "data");

    public static string Schemas => Path.Combine(Data, "schemas");

    public static string Climatology => Path.Combine(Data, "climatology");

    public static string FixturesGpx => Path.Combine(Root, "fixtures", "gpx");

    public static string Cache => Path.Combine(Root, "backend", "tools", "Zlapi.DataGen", ".cache");

    private static string FindRoot()
    {
        foreach (var start in new[] { Environment.CurrentDirectory, AppContext.BaseDirectory })
        {
            var dir = new DirectoryInfo(start);
            while (dir is not null)
            {
                if (File.Exists(Path.Combine(dir.FullName, "PLAN.md")) && Directory.Exists(Path.Combine(dir.FullName, "data")))
                {
                    return dir.FullName;
                }

                dir = dir.Parent;
            }
        }

        throw new InvalidOperationException("Could not locate the repository root (a folder with PLAN.md and data/).");
    }
}
