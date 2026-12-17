# Changelog

## 2026-12-17

### Changed

- Route elevations fall back to MET Norway (yr) when Open-Meteo's elevation API fails (HTTP 429 / daily limit and its cooldown, a spent local budget, 5xx, timeouts, an open circuit), like forecasts already do. Before, route analysis on Plan, suggested routes and briefings for a route whose elevations were not cached answered 503. MET Norway has no elevation API: the fallback reads the ground altitude MET returns with a point forecast, for at most 40 points per route, and interpolates in between. Its terrain model is coarse (often 100–400 m off on steep ground), so the profile is smoother than the terrain: ascent, moving time, steepness and grade are rough and usually understated. Such results carry `elevation.reduced_detail`, list MET Norway as the source, and Plan and the suggested-routes panel mark those figures with "≈" and say why. Only Open-Meteo profiles are cached under the route, so the next request tries Open-Meteo again.
- Rescue context without `alt` uses MET Norway's altitude for the position when Open-Meteo fails, with `rescue.altitude_rough`. `rescue.altitude_unknown` now only appears when both fail.
- Known limit: the seasonal outlook (Open-Meteo archive) still has no fallback; MET Norway has no climate archive. It still answers without values (`climatology.unavailable`).

## 2026-12-14

### Added

- Suggested routes on the summit page. A new panel lists up to three ascents to the selected peak, each from a nearby road access point (trailhead, parking or village from `roadheads.geojson`) on a different side of the mountain. Starts lie 0.3–10 km from the summit in a straight line and at least 60° apart as seen from it; a village counts as 1.5× farther when ranking, so a trailhead or parking nearby wins. Each start is routed to the summit with openrouteservice and analysed like an uploaded route (distance, ascent, moving time, grade), shortest time first. Tap a route to draw it on the summit map; "Open in Plan" makes it the trip.
- API: `GET /api/summits/{id}/routes` → `SuggestedRouteList`. Routing or elevation failures never fail the request: fewer or no routes come back with a warning (`routes.partial`, `routes.unavailable`, `routes.none_found`, `routes.no_roadhead`). Results are provisional and cached with the routing and elevation caches (24 h). The endpoint shares the route-analysis rate limit.

## 2026-12-12

### Added

- The Plan panel ends with a link to [Atrapos](https://atrapos-1mgb.onrender.com/), the route and POI manager for Suunto watches, with its logo. It opens in a new tab. Set the URL with `VITE_ATRAPOS_URL` (frontend build) or `ATRAPOS_URL` (Docker build arg via Compose); an empty value hides the link.

### Fixed

- Forecasts fall back to MET Norway in time when Open-Meteo is slow. Before, a slow Open-Meteo could take three attempts (up to 24 s), longer than the briefing's 15 s window section, so the briefing showed no weather window instead of the MET Norway forecast. Open-Meteo now gets one attempt timeout in all (`Upstreams:OpenMeteo:TimeoutSeconds`, 8 s), then MET Norway is asked. Every Open-Meteo forecast failure falls back the same way: HTTP 429 / daily limit and the cooldown after it, a spent local budget, 5xx, timeouts, an open circuit. Integration tests now cover each of these for the summit window and the briefing.
- Known limit: MET Norway has no elevation profile or 20-year archive. When Open-Meteo is rate-limited, a briefing or route analysis whose route elevations are not already cached (24 h, in memory, so lost when the server restarts) still answers 503 (`upstream.unavailable`, then `upstream.quota_exhausted`), because times and grade depend on the profile. Rescue context answers without altitude (`rescue.altitude_unknown`). The seasonal outlook answers without values (`climatology.unavailable`).
- Two-point routing failed with "openrouteservice answered HTTP 410 Gone". openrouteservice shut down `api.openrouteservice.org` on 2026-11-24 and moved to `api.heigit.org`. `Upstreams:OpenRouteService:BaseUrl` is now `https://api.heigit.org/openrouteservice/`. Existing API keys work unchanged. Deployments that override `Upstreams__OpenRouteService__BaseUrl` can drop the override.

## 2026-12-11

### Changed

- Wildlife presence now comes live from GBIF. For each 5 km cell, one GBIF request counts the records since 2000 of every listed species in the cell and its 8 neighbours (about 15 × 15 km). No records means the species is not listed; otherwise likelihood is `min(1, 0.15 + 0.25 · log10(records))`. Month and altitude no longer change presence. Each species card shows "N GBIF records within about 7 km since 2000".
- If GBIF is unavailable, no species are listed and the page says presence is unknown (`gbif.unavailable`), instead of falling back to stored estimates.
- Briefings rank every sampled route cell by live GBIF presence (one cached request per cell) instead of the stored model.
- API: `SpeciesPresence.gbifRecordsInCell` (nullable) is replaced by `gbifRecordsNearby` (integer).

### Removed

- The hand-drawn ranges, altitude bands, active months and base likelihoods from `data/species.json` and its schema. The file now only names the species and holds their risk, advice, protection and GBIF key.
- The separate kri-kri entry: GBIF has no key of its own for it, so it is listed with the wild goat as «Αίγαγρος (κρι-κρι)» (key 4262706). 12 species remain.

### Fixed

- Random CI failures in the backend integration tests: on slow runners, stand-in services that answer at once sometimes exceeded the 1 s test timeout (elevation, EFFIS), so unrelated tests failed. Tests now allow 3 s per attempt, and the timeout tests stall for 15 s, longer than any request can wait, so they still check the timeout handling. The integration tests take about 85 s locally instead of about 35 s.

## 2026-12-10

### Added

- The Decide map shows more peaks as you zoom in. Zoomed out it shows the featured summits; from zoom 7 it also shows the highest 100 peaks in the visible area as smaller grey dots, loaded from `/api/summits?bbox=…`, so closer views reveal smaller peaks. Any peak opens its go / no-go page.
- Error boxes now say exactly what failed under the friendly message: the server's reason (for example "OpenRouteService: no API key is configured on the server…", "openrouteservice answered HTTP 403 Forbidden: …" or "no answer within the time limit"), the error code and the HTTP status.
- _Save offline_ can download the map of the trip's area to the device, behind the new `Features:OfflineMapDownload` setting (default `false`; on in `appsettings.Development.json` and in `docker-compose.yml`). It needs the app to serve the local basemap (`/tiles/greece.pmtiles`); map areas are never downloaded from `tile.openstreetmap.org`, whose tile policy forbids it. Before downloading, the app works out the exact size from the basemap's index (about 2 MB for Olympus, 8 MB for North Pindos) and shows it with the free space, then asks: _Download map and save_, _Save without the map_ or _Cancel_. The download shows progress and can be cancelled; a cancelled or failed download leaves nothing behind.
- Saved maps are used whenever the network is unavailable: the map and its labels are read from the device.
- Removing a trip from _Saved_ also removes its map from the device. Map parts shared with another saved trip are kept until no trip needs them.
- A thin loading bar under the header while data loads or saves (after 250 ms, so quick answers don't flash it), and a spinner with "Loading…" above the placeholder blocks. It stays still for users who prefer reduced motion and is hidden in print.
- Each day box in the summit date strip shows the weather for the scored 08:00–16:00 hours: temperature range, strongest gust and total precipitation. Beyond the forecast range it shows the typical maximum temperature and wind (marked ≈). Screen readers hear one sentence per day; on phones the strip scrolls sideways so the boxes never overflow.

### Changed

- The seasonal outlook shown for dates beyond the 14-day forecast now comes live from the Open-Meteo Historical Weather API (ERA5) instead of 51 precomputed files. For each request the BFF reads the same date ±7 days in every year from 2005 to 2024 at the summit's altitude (20 small requests, about 21 of Open-Meteo's weighted calls) and computes p10/p50/p90 of the daily maximum temperature and wind. Results are kept in memory for `Cache:ClimatologyDays` (30 days) because past years do not change; nothing is written to disk. New settings: `Upstreams:OpenMeteoArchive` (base URL, 10 s timeout, 2,000 requests a day) and `Cache:ClimatologyDays`.
- The outlook now also works for any summit and for a briefing's high point, not only for the 51 featured summits that had a file.
- When the archive cannot be reached, the summit window still answers with the `climatology.unavailable` warning, and the page says the outlook could not be loaded right now.

- The map now shows OpenStreetMap tiles, loaded by your browser from `tile.openstreetmap.org`, whenever the local basemap is not installed. This is the case on the hosted app, where the map used to be a blank background with a "Basemap not installed (make tiles)" notice. Nothing is downloaded at build time. If `make tiles` has written `greece.pmtiles` and the app serves it, the app keeps using that local vector basemap.
- With the OpenStreetMap map, _Save offline_ saves the briefing, rescue details and route without map tiles. The button no longer shows a map size, and the confirmation says the online map cannot be stored for offline use (the OpenStreetMap tile policy does not allow downloading tiles in bulk).
- The map credits read "© OpenStreetMap contributors" with the OpenStreetMap map and add "· Protomaps" only with the local basemap.
- The Content Security Policy allows images and requests from `https://tile.openstreetmap.org`. The `Referrer-Policy` is now `strict-origin-when-cross-origin` instead of `no-referrer`, because the OpenStreetMap tile servers refuse browser requests without a Referer. Other sites receive only the app's origin, never the page path or the route in the address.
- The Greek no-go verdict now reads «Δυσμενές».
- Greek wording reviewed across the app (labels, factors and the weather-details view), with matching English adjustments.

### Removed

- `data/climatology/` (51 files), its JSON Schema, and the DataGen `climatology` command. DataGen no longer stores any weather or climate data; the Open-Meteo Historical Weather API was dropped from `data/manifest.json` sources.

### Fixed

- Routing between two points on /plan: a missing openrouteservice API key now returns `upstream.not_configured` with an explanation instead of a generic "service unavailable". When openrouteservice finds no route, the answer is `route.no_route` (422) with the reason (which point is too far from a path, or that the points are not connected) instead of a 503. Points up to 1 km from a path now snap to it (openrouteservice's default is 350 m), so a tap on a summit works.
- The route is found as soon as the finish is tapped, a failed search offers _Try again_, and moving a point clears the previous error.
- _Open_ on a saved trip now shows the saved briefing when the device is offline or the server cannot be reached, with a note saying when it was saved. Before, the briefing page tried to load it again and showed an error.
- Importing trips no longer brings in the exporting device's map details; a trip keeps the map already saved on this device, if any.
