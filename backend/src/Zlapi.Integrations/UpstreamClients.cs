namespace Zlapi.Integrations;

public sealed class OpenMeteoClient(HttpClient httpClient)
{
    public HttpClient HttpClient { get; } = httpClient;
}

public sealed class OpenRouteServiceClient(HttpClient httpClient)
{
    public HttpClient HttpClient { get; } = httpClient;
}

public sealed class EffisClient(HttpClient httpClient)
{
    public HttpClient HttpClient { get; } = httpClient;
}

public sealed class GbifClient(HttpClient httpClient)
{
    public HttpClient HttpClient { get; } = httpClient;
}

public sealed class UpstreamHttpClient(HttpClient httpClient)
{
    public HttpClient HttpClient { get; } = httpClient;
}
