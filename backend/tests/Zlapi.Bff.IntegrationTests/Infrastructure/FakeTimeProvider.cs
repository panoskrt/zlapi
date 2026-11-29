namespace Zlapi.Bff.IntegrationTests.Infrastructure;

/// <summary>Minimal settable clock for tests.</summary>
public sealed class FakeTimeProvider(DateTimeOffset now) : TimeProvider
{
    private DateTimeOffset _now = now;

    public override DateTimeOffset GetUtcNow() => _now;

    public void Advance(TimeSpan by) => _now += by;
}
