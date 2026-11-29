using System.Reflection;

namespace Zlapi.Domain.Tests;

/// <summary>PLAN.md §5.2: Zlapi.Domain is pure — no HTTP, configuration, file IO or logging dependencies.</summary>
public sealed class DomainPurityTests
{
    private static readonly string[] ForbiddenAssemblyPrefixes =
    [
        "System.Net.Http",
        "Microsoft.Extensions.Configuration",
        "Microsoft.Extensions.Logging",
        "Microsoft.Extensions.Http",
        "Microsoft.AspNetCore",
    ];

    [Fact]
    public void Domain_DoesNotReferenceInfrastructureAssemblies()
    {
        var domain = Assembly.Load("Zlapi.Domain");

        var offending = domain.GetReferencedAssemblies()
            .Select(a => a.Name ?? "")
            .Where(n => ForbiddenAssemblyPrefixes.Any(p => n.StartsWith(p, StringComparison.Ordinal)))
            .ToList();

        offending.ShouldBeEmpty();
    }
}
