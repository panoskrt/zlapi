namespace Zlapi.Bff.Options;

public sealed class TelemetryOptions
{
    public const string SectionName = "Telemetry";

    public string OtlpEndpoint { get; init; } = string.Empty;
}
