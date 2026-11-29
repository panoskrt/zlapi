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

    [Theory]
    [InlineData(null, "{\"error\":true,\"reason\":\"Daily API request limit exceeded. Please try again tomorrow.\"}", "2026-07-02T00:00:00Z")]
    [InlineData(null, "{\"error\":true,\"reason\":\"Hourly API request limit exceeded.\"}", "2026-07-01T13:00:00Z")]
    [InlineData(null, "{\"error\":true,\"reason\":\"Minutely API request limit exceeded.\"}", "2026-07-01T12:31:00Z")]
    [InlineData(null, null, "2026-07-01T12:31:00Z")]
    [InlineData(120, "Daily", "2026-07-01T12:32:00Z")] // Retry-After wins over the body
    [InlineData(172_800, null, "2026-07-02T12:30:00Z")] // capped at one day
    public void CooldownEnd_FollowsRetryAfterThenTheLimitName(int? retryAfterSeconds, string? body, string expected)
    {
        var now = new DateTimeOffset(2026, 7, 1, 12, 30, 0, TimeSpan.Zero);
        TimeSpan? retryAfter = retryAfterSeconds is { } s ? TimeSpan.FromSeconds(s) : null;

        UpstreamBudgetTracker.CooldownEnd(now, retryAfter, null, body).ShouldBe(DateTimeOffset.Parse(expected, System.Globalization.CultureInfo.InvariantCulture));
    }

    [Fact]
    public async Task Handler_After429_FailsFastUntilTheLimitResets()
    {
        var clock = new FakeTimeProvider(new DateTimeOffset(2026, 7, 1, 23, 0, 0, TimeSpan.Zero));
        var tracker = new UpstreamBudgetTracker(clock);
        var inner = new CountingHandler
        {
            Respond = () => new HttpResponseMessage(HttpStatusCode.TooManyRequests)
            {
                Content = new StringContent("{\"error\":true,\"reason\":\"Daily API request limit exceeded. Please try again tomorrow.\"}"),
            },
        };
        using var invoker = new HttpMessageInvoker(new UpstreamBudgetHandler("OpenMeteo", 0, tracker) { InnerHandler = inner });
        var ct = TestContext.Current.CancellationToken;

        using (var first = new HttpRequestMessage(HttpMethod.Get, "http://upstream.test/a"))
        {
            using var res = await invoker.SendAsync(first, ct);
            res.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
            (await res.Content.ReadAsStringAsync(ct)).ShouldContain("Daily"); // the body is still readable
        }

        using (var second = new HttpRequestMessage(HttpMethod.Get, "http://upstream.test/b"))
        {
            await Should.ThrowAsync<UpstreamBudgetExceededException>(() => invoker.SendAsync(second, ct));
        }

        inner.Calls.ShouldBe(1);

        clock.Advance(TimeSpan.FromHours(1)); // midnight UTC: the daily quota is back
        inner.Respond = () => new HttpResponseMessage(HttpStatusCode.OK);
        using var third = new HttpRequestMessage(HttpMethod.Get, "http://upstream.test/c");
        (await invoker.SendAsync(third, ct)).StatusCode.ShouldBe(HttpStatusCode.OK);
        inner.Calls.ShouldBe(2);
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

        public Func<HttpResponseMessage> Respond { get; set; } = () => new HttpResponseMessage(HttpStatusCode.OK);

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            return Task.FromResult(Respond());
        }
    }
}
