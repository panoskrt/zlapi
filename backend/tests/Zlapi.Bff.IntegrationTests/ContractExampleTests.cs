using System.Text.Json;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.IntegrationTests.Infrastructure;

namespace Zlapi.Bff.IntegrationTests;

/// <summary>§5.4 Contract: each contracts/examples/*.json deserializes (strictly) into its DTO or ProblemDetails.</summary>
public sealed class ContractExampleTests
{
    private static readonly Dictionary<string, Type> ByOperation = new(StringComparer.Ordinal)
    {
        ["getConfig"] = typeof(ClientConfig),
        ["analyzeRoute"] = typeof(RouteAnalysis),
        ["listSummits"] = typeof(SummitList),
        ["getSummit"] = typeof(SummitDetail),
        ["getSummitWindow"] = typeof(SummitWindow),
        ["getSuggestedRoutes"] = typeof(SuggestedRouteList),
        ["getFireDanger"] = typeof(FireDanger),
        ["getWildlifeSpecies"] = typeof(SpeciesAtCell),
        ["getHerdSafety"] = typeof(HerdSafety),
        ["getRescueContext"] = typeof(RescueContext),
        ["createBriefing"] = typeof(Briefing),
    };

    public static TheoryData<string> Examples
    {
        get
        {
            var data = new TheoryData<string>();
            foreach (var f in Directory.EnumerateFiles(Path.Combine(AppContext.BaseDirectory, "Examples"), "*.json").Order(StringComparer.Ordinal))
            {
                data.Add(Path.GetFileName(f));
            }

            return data;
        }
    }

    [Fact]
    public void EveryOperationHasAnOkExample()
    {
        var names = Examples.Select(e => (string)e.Data).ToList();
        foreach (var op in ByOperation.Keys)
        {
            names.ShouldContain(n => n.StartsWith(op + ".", StringComparison.Ordinal), $"missing example for {op}");
        }
    }

    [Theory]
    [MemberData(nameof(Examples))]
    public void Example_DeserializesStrictly(string file)
    {
        var json = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Examples", file));
        var op = file.Split('.')[0];
        ByOperation.ShouldContainKey(op);
        using var doc = JsonDocument.Parse(json);
        if (doc.RootElement.TryGetProperty("status", out _) && doc.RootElement.TryGetProperty("code", out var code))
        {
            code.GetString().ShouldNotBeNullOrEmpty();
            doc.RootElement.GetProperty("title").GetString().ShouldNotBeNullOrEmpty();
            return;
        }

        var value = JsonSerializer.Deserialize(json, ByOperation[op], Api.Strict);
        value.ShouldNotBeNull();
    }
}
