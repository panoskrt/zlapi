using System.Text.Json;
using System.Text.Json.Serialization;
using Shouldly;
using Zlapi.Bff.Dtos;

namespace Zlapi.Bff.IntegrationTests;

/// <summary>Every example under contracts/examples must deserialize strictly into its DTO.</summary>
public sealed class ContractExamplesTests
{
    private static readonly JsonSerializerOptions StrictOptions = new(JsonSerializerDefaults.Web)
    {
        NumberHandling = JsonNumberHandling.Strict,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        RespectNullableAnnotations = true,
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower, allowIntegerValues: false) }
    };

    private static readonly Dictionary<string, Type> TypesByPrefix = new(StringComparer.Ordinal)
    {
        ["config"] = typeof(ClientConfig),
        ["summits-list"] = typeof(SummitList),
        ["summit-detail"] = typeof(SummitRef),
        ["places"] = typeof(PlaceList),
        ["routes-analyze"] = typeof(RouteAnalysis),
        ["summit-window"] = typeof(SummitWindow),
        ["fire-danger"] = typeof(FireDanger),
        ["wildlife-species"] = typeof(SpeciesAtCell),
        ["safety-animals"] = typeof(HerdSafety),
        ["rescue-context"] = typeof(RescueContext),
        ["briefing"] = typeof(Briefing)
    };

    public static TheoryData<string> ExampleFiles()
    {
        var data = new TheoryData<string>();
        foreach (var file in Directory.EnumerateFiles(ExamplesDirectory(), "*.json").Order(StringComparer.Ordinal))
        {
            data.Add(Path.GetFileName(file));
        }

        return data;
    }

    [Theory]
    [MemberData(nameof(ExampleFiles))]
    public void ExampleDeserializesIntoItsContractType(string fileName)
    {
        var json = File.ReadAllText(Path.Combine(ExamplesDirectory(), fileName));
        using var document = JsonDocument.Parse(json);
        if (document.RootElement.TryGetProperty("status", out var status) && status.ValueKind == JsonValueKind.Number)
        {
            document.RootElement.GetProperty("code").GetString().ShouldNotBeNullOrWhiteSpace();
            return;
        }

        var prefix = fileName[..fileName.IndexOf('.', StringComparison.Ordinal)];
        TypesByPrefix.TryGetValue(prefix, out var type).ShouldBeTrue($"No contract type registered for {fileName}.");
        var value = JsonSerializer.Deserialize(json, type!, StrictOptions);
        value.ShouldNotBeNull();
        JsonSerializer.Serialize(value, type!, StrictOptions).ShouldNotBeNullOrWhiteSpace();
    }

    internal static string ExamplesDirectory()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !Directory.Exists(Path.Combine(directory.FullName, "contracts", "examples")))
        {
            directory = directory.Parent;
        }

        return directory is null
            ? throw new DirectoryNotFoundException("contracts/examples was not found above the test output directory.")
            : Path.Combine(directory.FullName, "contracts", "examples");
    }
}
