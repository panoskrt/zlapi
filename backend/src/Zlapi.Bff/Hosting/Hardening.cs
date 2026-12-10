using System.Diagnostics.Metrics;

namespace Zlapi.Bff.Hosting;

/// <summary>Application metrics (T-505). Upstream latency comes from the HttpClient instrumentation (<c>http.client.request.duration</c>).</summary>
public static class ZlapiMetrics
{
    public const string MeterName = "Zlapi.Bff";

    private static readonly Meter Meter = new(MeterName);

    /// <summary>Cache lookups, tagged <c>area</c> and <c>result</c> = hit|miss; the hit ratio is hits / total.</summary>
    public static readonly Counter<long> CacheLookups = Meter.CreateCounter<long>("zlapi.cache.lookups", description: "Cache lookups by area and result.");

    /// <summary>Requests rejected by the rate limiter, tagged <c>path</c>.</summary>
    public static readonly Counter<long> RateLimitRejections = Meter.CreateCounter<long>("zlapi.ratelimit.rejections", description: "Requests rejected by the rate limiter.");

    public static void CacheResult(string area, bool hit) =>
        CacheLookups.Add(1, new KeyValuePair<string, object?>("area", area), new KeyValuePair<string, object?>("result", hit ? "hit" : "miss"));
}

public static class SecurityHeaders
{
    /// <summary>OpenStreetMap raster tiles, the basemap when no local archive is served (the browser fetches them).</summary>
    public const string OsmTileOrigin = "https://tile.openstreetmap.org";

    /// <summary>Same-origin CSP for the SPA (D-07) plus the OSM tile server; MapLibre needs blob: workers and inline styles.</summary>
    public const string ContentSecurityPolicy =
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: " + OsmTileOrigin + "; " +
        "font-src 'self'; connect-src 'self' " + OsmTileOrigin + "; worker-src 'self' blob:; child-src 'self' blob:; manifest-src 'self'; " +
        "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

    /// <summary>CSP, HSTS (outside Development), nosniff and Referrer-Policy on every response.</summary>
    public static IApplicationBuilder UseSecurityHeaders(this IApplicationBuilder app, IHostEnvironment env) =>
        app.Use(async (ctx, next) =>
        {
            ctx.Response.OnStarting(() =>
            {
                var h = ctx.Response.Headers;
                h.XContentTypeOptions = "nosniff";
                // The OSM tile servers refuse browser requests without a Referer; cross-origin requests carry
                // only the origin (never the path or the #fragment that holds the route).
                h["Referrer-Policy"] = "strict-origin-when-cross-origin";
                h["Permissions-Policy"] = "geolocation=(self), camera=(), microphone=()";
                var devTools = env.IsDevelopment() && (ctx.Request.Path.StartsWithSegments("/scalar") || ctx.Request.Path.StartsWithSegments("/openapi"));
                if (!devTools)
                {
                    h.ContentSecurityPolicy = ContentSecurityPolicy;
                }

                if (!env.IsDevelopment())
                {
                    h.StrictTransportSecurity = "max-age=31536000; includeSubDomains";
                }

                return Task.CompletedTask;
            });
            await next(ctx).ConfigureAwait(false);
        });
}
