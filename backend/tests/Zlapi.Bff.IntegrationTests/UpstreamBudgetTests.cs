using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Polly.Timeout;
using Zlapi.Bff.Errors;
using Zlapi.Bff.IntegrationTests.Infrastructure;
using Zlapi.Integrations.Http;

namespace Zlapi.Bff.IntegrationTests;

public sealed class UpstreamBudgetTests
{
    private static readonly DateTimeOffset Noon = new(2026, 7, 1, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Tracker_AllowsUpToBudget_ThenRefuses()
    {
        var tracker = new UpstreamBudgetTracker(new FakeTimeProvider(Noon));

        tracker.TryConsume("OpenMeteo", 2).ShouldBeTrue();
        tracker.TryConsume("OpenMeteo", 2).ShouldBeTrue();
        tracker.TryConsume("OpenMeteo", 2).ShouldBeFalse();
        tracker.UsedToday("OpenMeteo").ShouldBe(2);
    }

    [Fact]
    public void Tracker_CountsEachUpstreamSeparately()
    {
        var tracker = new UpstreamBudgetTracker(new FakeTimeProvider(Noon));

        tracker.TryConsume("OpenMeteo", 1).ShouldBeTrue();
        tracker.TryConsume("Gbif", 1).ShouldBeTrue();
        tracker.TryConsume("OpenMeteo", 1).ShouldBeFalse();
    }

    [Fact]
    public void Tracker_ZeroBudget_IsUnlimited()
    {
        var tracker = new UpstreamBudgetTracker(new FakeTimeProvider(Noon));

        for (var i = 0; i < 1000; i++)
        {
            tracker.TryConsume("Gbif", 0).ShouldBeTrue();
        }
    }

    [Fact]
    public void Tracker_ResetsAtMidnightUtc()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 7, 1, 23, 59, 59, TimeSpan.Zero));
        var tracker = new UpstreamBudgetTracker(clock);
        tracker.TryConsume("OpenMeteo", 1).ShouldBeTrue();
        tracker.TryConsume("OpenMeteo", 1).ShouldBeFalse();

        clock.Advance(TimeSpan.FromSeconds(1));

        tracker.UsedToday("OpenMeteo").ShouldBe(0);
        tracker.TryConsume("OpenMeteo", 1).ShouldBeTrue();
    }

    [Fact]
    public async Task Handler_FailsFast_WithoutCallingUpstream_WhenBudgetSpent()
    {
        var tracker = new UpstreamBudgetTracker(new FakeTimeProvider(Noon));
        var inner = new CountingHandler();
        using var invoker = new HttpMessageInvoker(new UpstreamBudgetHandler("Ors", 1, tracker) { InnerHandler = inner });

        using var first = new HttpRequestMessage(HttpMethod.Get, "http://upstream.test/a");
        (await invoker.SendAsync(first, TestContext.Current.CancellationToken)).StatusCode.ShouldBe(HttpStatusCode.OK);

        using var second = new HttpRequestMessage(HttpMethod.Get, "http://upstream.test/b");
        var ex = await Should.ThrowAsync<UpstreamBudgetExceededException>(() => invoker.SendAsync(second, TestContext.Current.CancellationToken));

        ex.Upstream.ShouldBe("Ors");
        inner.Calls.ShouldBe(1);
    }

    [Fact]
    public async Task NamedUpstreamClients_HaveBudgetHandlerAndUserAgent()
    {
        await using var factory = new BffFactory(new Dictionary<string, string?>
        {
            ["Upstreams:OpenMeteo:DailyBudget"] = "1",
        });
        var services = factory.Services;
        var tracker = services.GetRequiredService<UpstreamBudgetTracker>();
        tracker.TryConsume(UpstreamNames.OpenMeteo, 1).ShouldBeTrue(); // spend the budget without any network

        using var client = services.GetRequiredService<IHttpClientFactory>().CreateClient(UpstreamNames.OpenMeteo);

        client.BaseAddress.ShouldBe(new Uri("http://127.0.0.1:9/openmeteo/"));
        client.DefaultRequestHeaders.UserAgent.ToString().ShouldStartWith("zlapi-bff/");
        await Should.ThrowAsync<UpstreamBudgetExceededException>(() => client.GetAsync(new Uri("forecast", UriKind.Relative), TestContext.Current.CancellationToken));
    }

    [Theory]
    [InlineData("budget", "upstream.quota_exhausted")]
    [InlineData("http", "upstream.unavailable")]
    [InlineData("timeout", "upstream.unavailable")]
    public async Task ExceptionHandler_MapsUpstreamFailures_To503Problem(string kind, string expectedCode)
    {
        await using var factory = new BffFactory();
        using var scope = factory.Services.CreateScope();
        var handler = scope.ServiceProvider.GetServices<IExceptionHandler>().OfType<UpstreamExceptionHandler>().Single();
        var context = new DefaultHttpContext { RequestServices = scope.ServiceProvider };
        context.Response.Body = new MemoryStream();
        Exception exception = kind switch
        {
            "budget" => new UpstreamBudgetExceededException("OpenMeteo"),
            "http" => new HttpRequestException("boom"),
            _ => new TimeoutRejectedException(),
        };

        (await handler.TryHandleAsync(context, exception, TestContext.Current.CancellationToken)).ShouldBeTrue();

        context.Response.StatusCode.ShouldBe(StatusCodes.Status503ServiceUnavailable);
        context.Response.Body.Position = 0;
        using var doc = await JsonDocument.ParseAsync(context.Response.Body, cancellationToken: TestContext.Current.CancellationToken);
        doc.RootElement.GetProperty("code").GetString().ShouldBe(expectedCode);
    }

    [Fact]
    public async Task ExceptionHandler_IgnoresUnrelatedExceptions()
    {
        await using var factory = new BffFactory();
        using var scope = factory.Services.CreateScope();
        var handler = scope.ServiceProvider.GetServices<IExceptionHandler>().OfType<UpstreamExceptionHandler>().Single();
        var context = new DefaultHttpContext { RequestServices = scope.ServiceProvider };

        (await handler.TryHandleAsync(context, new InvalidOperationException(), TestContext.Current.CancellationToken)).ShouldBeFalse();
    }

    private sealed class CountingHandler : HttpMessageHandler
    {
        public int Calls { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK));
        }
    }
}
