using System.Globalization;
using Microsoft.Extensions.Caching.Hybrid;
using Microsoft.Extensions.Options;
using Zlapi.Bff.Dtos;
using Zlapi.Bff.Errors;
using Zlapi.Bff.Options;
using Zlapi.Domain.Geo;
using Zlapi.Domain.Rescue;
using Zlapi.Domain.Weather;
using Zlapi.Integrations.OpenMeteo;
using Zlapi.ReferenceData;

namespace Zlapi.Bff.Services;

/// <summary>Rescue context (§11.8). In-process when the client sends <c>alt</c>; otherwise one cached elevation call.</summary>
public sealed class RescueService(
    ReferenceDataStore data,
    OpenMeteoClient openMeteo,
    HybridCache cache,
    TimeProvider time,
    IOptions<CacheOptions> cacheOptions) : IRescueService
{
    private static readonly (PointKind Kind, Dtos.PlaceKind Dto)[] Kinds =
        [(PointKind.Refuge, PlaceKind.Refuge), (PointKind.Water, PlaceKind.Water), (PointKind.Helipad, PlaceKind.Helipad), (PointKind.Roadhead, PlaceKind.Roadhead)];

    public async Task<ServiceResult<RescueContext>> GetAsync(double lat, double lon, int? altM, CancellationToken ct)
    {
        var p = new GeoPoint(lat, lon);
        if (!GreeceBounds.Contains(p))
        {
            return ApiProblem.Invalid("lat/lon must be inside Greece.");
        }

        if (altM is < -50 or > 3000)
        {
            return ApiProblem.Invalid("alt must be between -50 and 3000 m.");
        }

        var warnings = new List<string>();
        var usedElevation = false;
        if (altM is null)
        {
            try
            {
                usedElevation = true;
                var elev = await cache.TrackedAsync(
"elevation",
                    string.Create(CultureInfo.InvariantCulture, $"pos-elev:{lat:F4}:{lon:F4}"),
                    async token => (await openMeteo.GetElevationsAsync([new GeoPoint(Math.Round(lat, 4), Math.Round(lon, 4))], token).ConfigureAwait(false))[0],
                    new HybridCacheEntryOptions { Expiration = TimeSpan.FromHours(cacheOptions.Value.ElevationHours) },
                    cancellationToken: ct).ConfigureAwait(false);
                altM = (int)Math.Round(elev);
            }
            catch (Exception ex) when (Upstream.IsFailure(ex, ct))
            {
                warnings.Add("rescue.altitude_unknown");
            }
        }

        return Build(p, altM, time.GetUtcNow(), warnings, usedElevation);
    }

    internal RescueContext Build(GeoPoint p, int? altM, DateTimeOffset now, List<string> warnings, bool usedElevation)
    {
        var nearest = new List<NearestPlace>();
        int? roadheadMinutes = null;
        foreach (var (kind, dto) in Kinds)
        {
            if (data.Nearest(kind, p) is not { } target)
            {
                continue;
            }

            var km = Spherical.HaversineKm(p, target.Point);
            var minutes = RescueMath.EstMinutes(km, altM, target.AltM);
            if (kind == PointKind.Roadhead)
            {
                roadheadMinutes = minutes;
            }

            nearest.Add(new NearestPlace
            {
                Kind = dto,
                Id = target.Id,
                Names = Mapping.L(target.Names),
                DistanceKm = Math.Round(km, 1),
                BearingDeg = (int)Math.Round(Spherical.InitialBearingDeg(p, target.Point)) % 360,
                EstMinutes = minutes,
                Staffed = kind == PointKind.Refuge ? target.Staffed : null,
            });
        }

        if (roadheadMinutes is null)
        {
            warnings.Add("rescue.no_roadhead");
        }

        var (lo, hi) = RescueMath.GroundHours(roadheadMinutes ?? 0);
        var daylight = SolarCalculator.IsDaylight(now, p.Lat, p.Lon, AthensClock.Zone);
        var f = Domain.Geo.CoordinateFormats.Format(p);
        List<Source> sources = [Sources.Osm, Sources.ReferenceData];
        if (usedElevation)
        {
            sources.Add(Sources.OpenMeteo);
        }

        return new RescueContext
        {
            Position = new Position
            {
                Lat = Math.Round(p.Lat, 5),
                Lon = Math.Round(p.Lon, 5),
                AltM = altM,
                Formats = new Dtos.CoordinateFormats
                {
                    Decimal = f.Decimal,
                    Dms = f.Dms,
                    Egsa87 = new GridCoordinate { X = f.EgsaX, Y = f.EgsaY, Text = f.EgsaText },
                    Utm = new UtmCoordinate { Zone = f.UtmZone, E = f.UtmE, N = f.UtmN, Text = f.UtmText },
                },
            },
            Nearest = nearest,
            Coverage = new Coverage { Status = "unknown" },
            RescueEstimate = new RescueEstimate
            {
                GroundHours = [lo, hi],
                Helicopter = RescueMath.Helicopter(daylight) == HelicopterOutlookKind.UnlikelyAtNight ? HelicopterOutlook.UnlikelyAtNight : HelicopterOutlook.WeatherDependent,
                Provisional = true,
            },
            EmergencyNumber = "112",
            Meta = Sources.Meta(data.Manifest.DataUpdatedAt, sources, warnings, provisional: true),
        };
    }
}
