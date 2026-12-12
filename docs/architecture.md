# zlAPI Web — Architecture and integrations

This document covers how zlAPI Web is put together:
- the components and how requests flow through them;
- the HTTP API the browser uses;
- every third-party service the system depends on, including how it is called, cached, budgeted and degraded.

It describes the implementation on `agent/v1-implementation`. Product scope, fixed decisions (D-01 … D-14), formulas and the task board are in [PLAN.md](../PLAN.md). Why the big decisions were made is recorded in the ADRs in [docs/adr](adr/).

**Contents**

1. [System overview](#1-system-overview)
2. [Components](#2-components)
3. [Request flows](#3-request-flows)
4. [HTTP API reference](#4-http-api-reference)
5. [Third-party services](#5-third-party-services)
6. [Resilience, quotas and degradation](#6-resilience-quotas-and-degradation)
7. [Caching and offline](#7-caching-and-offline)
8. [Reference data and the DataGen pipeline](#8-reference-data-and-the-datagen-pipeline)
9. [Configuration and secrets](#9-configuration-and-secrets)
10. [Security and privacy](#10-security-and-privacy)
11. [Observability](#11-observability)
12. [Environments, build and deployment](#12-environments-build-and-deployment)
13. [Testing](#13-testing)
14. [Known limitations and pending work](#14-known-limitations-and-pending-work)

---

## 1. System overview

zlAPI Web is a **React progressive web app** served by an **ASP.NET Core backend-for-frontend (BFF)** from one origin. It helps hikers in the Greek mountains decide whether an outing is a good idea. There are four stages:
- **Plan:** route analysis.
- **Decide:** summit go / no-go.
- **Stay safe:** wildlife, herds and sheepdogs.
- **Get help:** position formats, nearest help, rough rescue time.

A **trip briefing** combines all four for one route on one date. The output is advisory only.

Three principles shape the architecture:

- **The browser talks only to the BFF (D-07, D-08).**
  - The BFF serves the app, the basemap and `/api/*`.
  - Every third-party data call is made server-side, so there is one cache, one place that holds API keys, one place for the safety maths, and no CORS.
- **No database (D-03, D-04).**
  - Server data is a set of versioned JSON/GeoJSON files in `/data`, loaded into memory at startup.
  - User data (saved trips, the current trip) lives only on the device or in the page URL (D-05).
- **Upstream failure is normal (§7.2).**
  - Each section of a response degrades on its own.
  - Only failures that make the whole answer meaningless, such as no elevations for a route, fail the request.

```mermaid
flowchart LR
    subgraph Device["Hiker's device"]
        PWA["React PWA<br/>(Vite build, service worker,<br/>IndexedDB, localStorage)"]
    end

    subgraph Server["zlAPI container (ASP.NET Core, .NET 10)"]
        BFF["Zlapi.Bff<br/>/ · /tiles/* · /api/*"]
        RD[("In-memory reference data<br/>loaded from /data")]
        Tiles[("Basemap<br/>wwwroot/tiles/greece.pmtiles<br/>+ glyphs")]
        BFF --- RD
        BFF --- Tiles
    end

    subgraph Upstreams["Third-party services (runtime)"]
        OM["Open-Meteo<br/>forecast + elevation"]
        ORS["openrouteservice<br/>foot-hiking directions"]
        EFFIS["EFFIS WMS<br/>fire danger"]
        GBIF["GBIF<br/>occurrence counts"]
    end

    PWA -- "HTTPS, same origin" --> BFF
    BFF -- "typed HttpClients<br/>resilience + budget" --> OM
    BFF --> ORS
    BFF --> EFFIS
    BFF --> GBIF

    subgraph Offline["Build-time tooling (never in CI)"]
        DG["Zlapi.DataGen"]
        TS["scripts/tiles.sh"]
    end
    DG -- "Overpass, Open-Meteo elevation,<br/>GBIF" --> DataFiles[("/data/*.json(geo)")]
    TS -- "Protomaps build,<br/>basemaps-assets fonts" --> Tiles
    DataFiles -. "copied into image" .-> RD
```

---

## 2. Components

### 2.1 Repository layout

| Path | What it is |
| --- | --- |
| `frontend/` | React 19 + TypeScript (strict) SPA built with Vite, pnpm |
| `backend/src/Zlapi.Bff` | ASP.NET Core Minimal API host: endpoints, services, options, hosting |
| `backend/src/Zlapi.Domain` | Pure domain maths: no I/O, no `HttpClient`, no clock; it uses `TimeProvider` |
| `backend/src/Zlapi.Integrations` | Typed upstream clients and HTTP plumbing (budget handler) |
| `backend/src/Zlapi.ReferenceData` | Loaders, models, spatial indexes and text search over `/data` |
| `backend/tools/Zlapi.DataGen` | Console tool that builds `/data` and `/fixtures` from public sources |
| `backend/tests/*` | Domain, reference data and BFF integration tests; WireMock recordings |
| `contracts/` | Generated `openapi.json` and canonical example payloads |
| `data/`, `fixtures/` | Versioned reference data, JSON Schemas, reference GPX routes |
| `scripts/tiles.sh` | Builds the local basemap |
| `Dockerfile`, `docker-compose*.yml`, `Makefile`, `.github/workflows/ci.yml` | Build, run, CI |

### 2.2 Backend (BFF)

```mermaid
flowchart TB
    subgraph Bff["Zlapi.Bff"]
        MW["Middleware pipeline"]
        EP["Endpoints<br/>Config · Routes · Summits · Safety · Rescue · Briefings"]
        SV["Services<br/>RouteAnalysis · Summit · Fire · Wildlife · Rescue · Briefing<br/>ForecastProvider · AthensClock"]
        OPT["Options (validated on start)"]
    end
    subgraph Integrations["Zlapi.Integrations"]
        C1["OpenMeteoClient"]
        C2["OpenRouteServiceClient"]
        C3["EffisClient"]
        C4["GbifClient"]
        BH["UpstreamBudgetHandler<br/>+ standard resilience handler"]
    end
    subgraph Domain["Zlapi.Domain (pure)"]
        D1["Routes: preparation, metrics, times, grade"]
        D2["Weather: scoring, wind chill, storm, solar"]
        D3["Wildlife: presence, risk ranks"]
        D4["Rescue: ETA, ground hours"]
        D5["Geo: EPSG:2100/UTM, polyline, 5 km grid, formats"]
        D6["Briefing rules: verdict, turnaround, worst cells"]
    end
    subgraph RefData["Zlapi.ReferenceData"]
        R1["ReferenceDataStore<br/>STRtree per point kind · summit search · polygons"]
    end
    MW --> EP --> SV
    SV --> Domain
    SV --> RefData
    SV --> Integrations
    C1 & C2 & C3 & C4 --> BH
```

**Middleware order** (from `Program.cs`):
1. security headers;
2. exception handler (maps upstream exceptions to 503 ProblemDetails);
3. status-code pages;
4. default and static files (`.pmtiles` and `.pbf` served with range support);
5. body-size limit on `POST /api/*`;
6. rate limiter;
7. output cache;
8. endpoints;
9. `/api/*` 404 fallback;
10. SPA fallback to `index.html` for client routes.

**Startup.** All option classes are validated on start: invalid configuration stops the process. Reference data is loaded eagerly, so a missing or invalid `/data` fails startup rather than the first request. The exception is the build-time OpenAPI generator, which only needs endpoint metadata.

**Domain purity.** A test enforces that `Zlapi.Domain` references no HTTP, configuration, logging or ASP.NET assemblies. Its only dependency is ProjNet, used for coordinate transforms.

### 2.3 Frontend (PWA)

| Area | Files | Notes |
| --- | --- | --- |
| Shell | `src/app/Shell.tsx`, `routes.tsx` | Header nav at ≥ 1024 px, bottom tab bar below; trip chip; language toggle (el/en) |
| Trip state | `src/state/trip.ts` | zustand store persisted to localStorage, synced both ways with the URL fragment `#r=<polyline>&d=<date>&t=<HH:mm>&s=<summitId>` |
| Data access | `src/features/*/api.ts`, `src/api/client.ts` | TanStack Query hooks over the generated `openapi-fetch` client; the only code that calls the network |
| Map | `src/map/MapCanvas.tsx`, `src/map/style.ts` | MapLibre GL + `pmtiles://` protocol; the topo style is built in code from the design palette |
| Design system | `src/ui/*` | Primitives, verdict/score/steepness components, SVG elevation chart, icons, mountain backdrop |
| Screens | `src/features/{plan,summits,safety,help,briefing,saved,info}` | One folder per route in PLAN §9 |
| Offline | `src/lib/offline/*`, `vite.config.ts` (PWA) | Dexie store for saved trips; Cache Storage for basemap ranges; service worker precaches the app shell |
| Copy | `src/locales/{el,en}.json` | Every UI string; a unit test enforces matching keys and coverage of server codes |
| Mocks | `src/mocks/*` | MSW handlers serving `contracts/examples`; used in dev (`VITE_MOCKS=1`), unit tests and CI e2e |
| Build-time settings | `src/lib/config.ts`, `src/vite-env.d.ts` | `VITE_ATRAPOS_URL`: the Atrapos link at the bottom of the Plan panel (`src/features/plan/AtraposLink.tsx`); see §9 |

---

## 3. Request flows

### 3.1 Route analysis — `POST /api/routes/analyze`

```mermaid
sequenceDiagram
    autonumber
    participant U as Browser
    participant W as Web Worker
    participant B as BFF
    participant C as HybridCache
    participant OM as Open-Meteo elevation
    participant ORS as openrouteservice

    alt File (GPX/KML/GeoJSON)
        U->>W: file text
        W-->>U: full-resolution encoded polyline (no simplification)
        U->>B: { polyline }
    else Two waypoints
        U->>B: { from, to }
        B->>C: ors:{from}:{to}
        C-->>B: miss
        B->>ORS: POST v2/directions/foot-hiking/geojson
        ORS-->>B: LineString
    end
    B->>B: validate (≤2 MB, ≤50k points, inside Greece)<br/>project EPSG:2100, Douglas–Peucker 5 m, resample 25 m (≤2,000)
    B->>C: elev:{routeKey}
    C-->>B: miss
    loop batches of 100 samples
        B->>OM: GET elevation?latitude=…&longitude=…
    end
    B->>B: median smoothing, ascent (5 m hysteresis), grades,<br/>Naismith/Tobler, bands, exposure, grade (T1–T5)
    B-->>U: RouteAnalysis (incl. simplified polyline + routeKey)
    U->>U: trip.setRoute(server polyline) → URL fragment
```

### 3.2 Summit window — `GET /api/summits/{id}/window`

1. Look up the summit in memory. If the date is beyond `ForecastHorizonDays`, return **climatology** with no score: p10/p50/p90 of the daily maximum temperature and wind over the same date ±7 days in 2005–2024, computed from the Open-Meteo archive read live at the summit's elevation (§5.2). Nothing is precomputed or stored; the result is cached in memory for `Cache:ClimatologyDays` (30). If the archive fails, the window still answers with `climatology: null` and the `climatology.unavailable` warning.
2. Get the 16-day forecast at the **summit's own elevation**:
   - Open-Meteo downscales statistically, so no extra lapse-rate correction is applied.
   - The forecast is cached per coordinates and elevation.
3. Get the fire danger for the date (EFFIS). On failure it becomes `unavailable` and adds a warning.
4. Score the 08:00–16:00 hours (§11.5): penalties, hard stops, verdict thresholds from `data/scoring.json`, best window, headline code.
5. Mark the result `stale` when the forecast is older than `StaleAfterHours`. This happens when a last-good copy is served after an upstream failure.

### 3.3 Trip briefing — `POST /api/briefings`

```mermaid
sequenceDiagram
    autonumber
    participant U as Browser
    participant B as BriefingService
    participant R as RouteAnalysisService
    participant S as SummitService
    participant F as FireService
    participant W as WildlifeService
    participant X as RescueService

    U->>B: { polyline, date, startTime, summitId? }
    B->>R: analyse (cached by routeKey)
    alt route fails
        B-->>U: 4xx / 503 ProblemDetails (whole request fails)
    end
    par each with its own timeout (15/12/15/10 s)
        B->>S: window at summit (or route high point), arrival ±2 h
    and
        B->>F: fire danger at the high point
    and
        B->>W: GBIF presence for cells every 1 km (one cached request each), keep the worst 3
    and
        B->>X: rescue context at the high point (in-process)
    end
    B->>B: schedule (start, refuge ≤300 m, high point,<br/>turnaround, sunset), verdict rule, section health
    B-->>U: Briefing (sections ok / degraded / unavailable)
```

A failed or timed-out section becomes `unavailable` (its value is `null` or empty). A section that returns with data gaps becomes `degraded`. Neither fails the request.

---

## 4. HTTP API reference

The contract is **generated from the BFF at build time** into [`contracts/openapi.json`](../contracts/openapi.json) (OpenAPI 3.1). The frontend client types are generated from it, and CI fails on drift. Canonical example payloads for every operation and case are in [`contracts/examples/`](../contracts/examples/). In Development, the interactive reference (Scalar) is at `/scalar`.

### 4.1 Conventions

- **Base path:** `/api`. JSON, camelCase. Numbers are always JSON numbers (strict number handling).
- **Units are in field names:** `distanceKm`, `altM`, `gustKmh`, `tempC`, `durationMin`.
- **Times:** ISO-8601 with an offset, wall-clock in `Europe/Athens`.
- **Coordinates:** WGS84 `lat`/`lon`; GeoJSON is `[lon, lat]`.
- **Every data response carries `meta`:**

  ```json
  { "dataUpdatedAt": "2026-11-29T09:52:00+02:00",
    "sources": [{ "name": "Open-Meteo", "url": "https://open-meteo.com/", "licence": "CC-BY-4.0" }],
    "attribution": "© Open-Meteo", "warnings": ["forecast.stale"], "provisional": true }
  ```

  `sources` and `attribution` must be shown wherever the data is displayed. `provisional: true` marks values pending a human gate.
- **The server returns codes, not prose (D-11).** Headlines (`summit.thunderstorms`, …), statuses and warnings are codes; the UI translates them.
- **Errors** are RFC 9457 ProblemDetails with a machine-readable `code`:

  ```json
  { "type": "...", "title": "Route outside Greece", "status": 422,
    "detail": "At least one point is outside the supported area.", "code": "route.out_of_area" }
  ```

### 4.2 Endpoints

| Method and path | Purpose | Inputs | Success | Errors (`code`) | Rate limit |
| --- | --- | --- | --- | --- | --- |
| `GET /api/config` | Client runtime config | — | `ClientConfig` (feature flags, map style URL, languages, forecast horizon, stale threshold) | — | default |
| `POST /api/routes/analyze` | Route metrics | body `{polyline}` or `{from:{lat,lon}, to:{lat,lon}}` | `RouteAnalysis` | 400 `request.invalid`, `route.malformed`; 413 `route.too_large`; 422 `route.too_short`, `route.out_of_area`, `route.too_long`; 503 `upstream.unavailable`, `upstream.quota_exhausted` | **analyze** |
| `GET /api/summits` | Search summits | `q` (≤ 100 chars, Greek or Latin, accent-insensitive), `bbox=minLon,minLat,maxLon,maxLat`, `featured` | `SummitList` (≤ 100 items) | 400 `request.invalid` | default |
| `GET /api/summits/{id}` | One summit | path `id` (slug) | `SummitDetail` | 404 `not_found` | default |
| `GET /api/summits/{id}/window` | Go / no-go window | `date=YYYY-MM-DD` (today or later) | `SummitWindow` (`forecast` or `climatology`) | 400; 404; 503 `upstream.*` (no forecast and no last-good copy) | default |
| `GET /api/fire/danger` | Fire danger | `lat`, `lon` (inside Greece), `date` | `FireDanger`; upstream failure → 200 `level: "unavailable"` + warning | 400 | default |
| `GET /api/wildlife/species` | Species for the 5 km cell | `lat`, `lon`, `month` (1–12), `alt` (optional, −50…3000) | `SpeciesAtCell` (cell geometry only, never the input point); GBIF failure → counts `null` + warning | 400 | default |
| `GET /api/safety/animals` | Herds and sheepdogs for the cell | `lat`, `lon`, `month` | `HerdSafety` | 400 | default |
| `GET /api/rescue/context` | Position formats, nearest help, rescue estimate | `lat`, `lon`, `alt` (optional) | `RescueContext`; elevation failure → `altM: null` + warning | 400 | default |
| `POST /api/briefings` | Trip briefing | body `{polyline, date, startTime:"HH:mm", summitId?}` | `Briefing` with per-section health | 400; 404 (summit); 413/422/503 (route) | **briefing** |
| `GET /health`, `/health/ready` | Liveness / readiness (reference data loaded) | — | 200 | 503 when not ready | — |
| `GET /tiles/*` | Basemap archive and glyphs (static, HTTP range) | — | 200 / 206 | 404 | — |

Rate limits are a fixed window per client IP: **analyze** and **briefing** 10/min, default 120/min. Over the limit returns 429 `rate_limited` with `Retry-After`. Request bodies on `POST /api/*` are capped at `Domain:MaxUploadBytes` (2 MB) before model binding.

### 4.3 Warning codes (`meta.warnings`)

| Code | Meaning |
| --- | --- |
| `forecast.stale` | The forecast is older than `StaleAfterHours`; the score is shown greyed out |
| `fire.unavailable` | No fire-danger value (EFFIS failed or has no data) |
| `gbif.unavailable` | GBIF counts failed; no species are listed because presence comes only from GBIF |
| `factor.unknown.<factor>` | A scoring factor had no data and was not scored |
| `climatology.unavailable` | Beyond the horizon and the Open-Meteo archive could not be read |
| `rescue.altitude_unknown` | Position altitude unknown; times assume flat terrain |
| `rescue.no_roadhead` | No road access point found for the ground estimate |
| `briefing.turnaround_before_summit` | The safe turnaround is before reaching the high point |
| `section.degraded.<window\|fire\|wildlife\|safety\|rescue>` | That briefing section is incomplete or unavailable |

---

## 5. Third-party services

### 5.1 Summary

| Service | Used for | Used by | Auth | Licence / attribution |
| --- | --- | --- | --- | --- |
| **Open-Meteo Forecast API** | Hourly summit forecast + daily sunrise/sunset | BFF (runtime) | none | CC BY 4.0, non-commercial free tier |
| **Open-Meteo Elevation API** | DEM altitude for route samples and positions | BFF (runtime), DataGen | none | CC BY 4.0 |
| **Open-Meteo Historical Weather (archive) API** | Daily past values (ERA5) for the seasonal outlook beyond the forecast | BFF (runtime) | none | CC BY 4.0 |
| **MET Norway Locationforecast 2.0** | Reduced-detail summit forecast when Open-Meteo fails | BFF (runtime, fallback only) | none (identifying User-Agent required) | CC BY 4.0 / NLOD |
| **openrouteservice** (HeiGIT) | Foot-hiking route between two points | BFF (runtime) | API key (`Authorization` header) | CC BY 4.0; routing data © OSM |
| **EFFIS / Copernicus EMS** (WMS) | Fire danger class / FWI | BFF (runtime) | none | CC BY 4.0 |
| **GBIF** | Species name → taxon key; live occurrence counts around each cell, which decide presence | DataGen (taxon keys), BFF (counts) | none | CC BY 4.0 (per dataset) |
| **OpenStreetMap via Overpass API** | Summits, refuges, springs, helipads, road access, regions, hiking relations | DataGen only | none | ODbL 1.0 |
| **Protomaps daily build** | Vector basemap extracted for Greece | `scripts/tiles.sh` only | none | ODbL (OSM data) |
| **protomaps/basemaps-assets** | Noto Sans glyph ranges (Latin, Greek, Cyrillic) | `scripts/tiles.sh` only | none | SIL OFL 1.1 |
| **go-pmtiles CLI** (GitHub releases) | Extracting the Greece bbox by HTTP range reads | `scripts/tiles.sh` only | none | BSD-3 |

At runtime the browser contacts **none** of these. The map tiles and glyphs are served from the zlAPI origin.

### 5.2 Open-Meteo

| | Forecast | Elevation | Archive (seasonal outlook) |
| --- | --- | --- | --- |
| Base URL (config) | `Upstreams:OpenMeteo:BaseUrl` = `https://api.open-meteo.com/v1/` | same | `Upstreams:OpenMeteoArchive:BaseUrl` = `https://archive-api.open-meteo.com/v1/` |
| Call | `GET forecast?latitude&longitude&elevation=<summit altM>&hourly=…&daily=sunrise,sunset&timezone=Europe/Athens&forecast_days=16` | `GET elevation?latitude=a,b,…&longitude=a,b,…` (≤ 100 points) | `GET archive?latitude&longitude&elevation=<summit altM>&start_date&end_date&daily=temperature_2m_max,wind_speed_10m_max&timezone=Europe/Athens`, one per year 2005–2024 covering the date ±7 days (20 requests, 4 at a time) |
| Hourly variables | `temperature_2m, wind_speed_10m, wind_gusts_10m, precipitation, precipitation_probability, weather_code, cape, freezing_level_height, visibility, wind_speed_700hPa, wind_speed_750hPa, geopotential_height_700hPa, geopotential_height_750hPa` | — | — |
| Client | `OpenMeteoClient.GetForecastAsync` | `OpenMeteoClient.GetElevationsAsync` | `OpenMeteoArchiveClient` via `ClimatologyProvider`; percentiles in `Zlapi.Domain` `ClimatologyRules` |
| Cache | 60 min per `lat:lon:alt`; last good copy kept 24 h in memory | 24 h per `routeKey`; positions per 4-dp coordinate | in memory, `Cache:ClimatologyDays` (30) per `lat:lon:alt:MM-dd` (past years do not change) |
| Timeout | 8 s per attempt | 8 s | 10 s per attempt |
| Daily budget | 8,000 calls (`DailyBudget`) | shared with forecast | 2,000 requests (100 outlooks) |
| On failure | Summit window: a last-good copy younger than `StaleAfterHours` (6 h); else the MET Norway fallback (§5.2.1); else an older last-good copy (marked `stale`); else 503. Briefing → window `unavailable` only when all of these fail | Route analysis → 503 (whole request); rescue → `altM: null` + warning | Window still 200: `climatology: null` + `climatology.unavailable`; any failed year fails the outlook (a partial sample would skew the percentiles) |

Free-tier limits are 600/min, 5,000/h, 10,000/day and 300,000/month, non-commercial ([terms](https://open-meteo.com/en/terms), checked 2026-11-29; see [docs/spikes/quotas.md](spikes/quotas.md)). Open-Meteo counts each coordinate in an elevation request as one call. It weights archive requests by the length of the date range, so the outlook uses 20 short requests (about 1.1 calls each, roughly 21 per outlook) instead of one 20-year request (about 520 calls).

#### 5.2.1 MET Norway fallback

- **Call:** `GET {Upstreams:MetNorway:BaseUrl}locationforecast/2.0/complete?lat&lon&altitude=<summit altM>` with `https://api.met.no/weatherapi/` as the base. Coordinates are rounded to 4 decimals, as MET's terms require; `altitude` corrects the temperature to the summit.
- **When:** only when Open-Meteo fails (HTTP error, timeout, 429 cooldown or spent budget) and no last-good Open-Meteo copy younger than 6 h exists. Cached 60 min per point, like Open-Meteo. An empty `BaseUrl` turns it off (Development and offline Docker mode).
- **Coverage:** hourly for about 2.5 days, then 6-hourly up to about 9.5 days; beyond that the window shows climatology as usual.
- **Reduced detail:** outside the Nordic area MET has no gusts, precipitation or thunder probability, CAPE, visibility, freezing level or pressure-level winds. `MetNorwayClient` maps:
  - gusts → not sent; the domain derives them from wind × `gustFactor` (1.4);
  - freezing level → summit altitude + T / 6.5 °C per km;
  - thunder → a symbol containing `thunder` becomes weather code 95 at 100 % (a conservative reading); other hours leave storm `unknown`;
  - visibility → `unknown`;
  - sunrise/sunset → `SolarCalculator`.
- **Response:** the window credits "MET Norway" instead of Open-Meteo and carries `forecast.reduced_detail` plus the `factor.unknown.*` warnings; a briefing marks the window section `degraded`.
- **Limits:** no published quota; the terms ask for an identifying User-Agent, caching and no more than 20 requests/s. `DailyBudget` is 5,000.

### 5.3 openrouteservice

- **Call:**
  - endpoint: `POST {Upstreams:OpenRouteService:BaseUrl}v2/directions/{Profile}/geojson`, with the profile set to `foot-hiking`;
  - body: `{"coordinates":[[lon,lat],[lon,lat]]}`;
  - header: `Authorization: <ApiKey>`.
- **Key:** `Upstreams:OpenRouteService:ApiKey`, supplied as an environment variable only. Without a key, two-point routing returns 503 `upstream.unavailable` and no call is made.
- **Cache and limits:** 24 h per waypoint pair. Daily budget 1,500 (the Standard plan is about 2,000 directions a day; still to be confirmed for the key you use). 10 s timeout.
- **Recording:** the WireMock recording is synthetic, built from the documented response shape, because no key was available when recording.

### 5.4 EFFIS (fire danger)

- **Call:**

  ```
  GET {Upstreams:Effis:BaseUrl}effis?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo&LAYERS=mf010.query&QUERY_LAYERS=mf010.query&STYLES=&CRS=EPSG:4326&BBOX=<lat±0.015,lon±0.015>&WIDTH=3&HEIGHT=3&I=1&J=1&INFO_FORMAT=application/vnd.ogc.gml&TIME=YYYY-MM-DD
  ```

- **Parsing:** `EffisClient` reads a numeric `fwi`/`value` attribute and maps it to EFFIS classes. The classes are provisional; verify them before relying on them:
  - very low < 5.2
  - low < 11.2
  - moderate < 21.3
  - high < 38.0
  - very high < 50.0
  - extreme ≥ 50
- **Current behaviour:** the public WMS returns the feature **without attribute values**, so the result is `unavailable` and the `fire` factor is scored as `unknown` (penalty 0, warning). The full investigation is in [docs/spikes/effis.md](spikes/effis.md).
- **Cache and limits:** 180 min per 2-dp coordinate and date. 10 s timeout. No budget.

### 5.5 GBIF

- **Runtime call:** `GET {Upstreams:Gbif:BaseUrl}occurrence/search?taxonKey=<k1>&taxonKey=<k2>…&geometry=<WKT polygon of the cell and its 8 neighbours>&year=2000,*&limit=0&facet=taxonKey&facetLimit=1000`. The `TAXON_KEY` facet gives the record count for each listed taxon (a species key also counts its subspecies).
- **What it decides:** whether a species is listed at all and how likely it is (PLAN §11.7). `species.json` only supplies names, risk and advice; there are no stored ranges, altitude bands or seasons.
- **When it's called:** once per cell for `/api/wildlife/species`, and once per sampled cell of a briefing route.
- **Cache and limits:** 7 days per `gbif:area:cell:size`. 8 s timeout. No budget.
- **Taxon keys:** DataGen resolves them with `GET https://api.gbif.org/v1/species/match?name=<scientific name>` and stores them in `data/species.json`; they are never typed from memory. Kri-kri has no key of its own in the GBIF backbone, so it is listed together with the wild goat as one species (`Capra hircus aegagrus`, key 4262706). Each species needs a unique key (checked by `make data-validate` and the data tests).
- **Privacy:** the query geometry is always the generalised cell, never the user's point (D-10).

### 5.6 OpenStreetMap (Overpass)

DataGen queries `https://overpass-api.de/api/interpreter` with backoff and caches responses for 7 days. It extracts:

| Data | OSM selection |
| --- | --- |
| Summits | `natural=peak` with `name` and `ele` |
| Refuges | `tourism=alpine_hut` (staffed), `amenity=shelter` (excluding public-transport, picnic and similar types), `tourism=wilderness_hut` |
| Springs | `natural=spring`, `amenity=drinking_water` |
| Helipads | `aeroway=helipad` |
| Road access (provisional, H5) | `highway=trailhead` ∪ `amenity=parking` within 200 m of a path/track ∪ `place=village\|hamlet`, deduplicated within 100 m |
| Regions | `admin_level=5` (the 13 regions) + Mount Athos |
| Reference routes | Hiking route relations (E4 and others), stitched into single tracks |

### 5.7 Basemap sources

`scripts/tiles.sh` (`make tiles`) builds the basemap in three steps:
1. Downloads **go-pmtiles v1.31.2**, verified against the sha256 digests GitHub publishes for each release asset.
2. Extracts the Greece bbox `19.3,34.7,29.7,41.8` (zoom ≤ 14 by default, about 500 MB) from `https://build.protomaps.com/<date>.pmtiles` using **HTTP range reads**, so the planet file is never downloaded.
3. Downloads Noto Sans glyph ranges from a pinned commit of `protomaps/basemaps-assets`.

Protomaps keeps only recent daily builds. If the pinned date returns 404, set `PROTOMAPS_BUILD`. The output is gitignored. In Docker it is mounted from `frontend/public/tiles` and is never baked into the image.

---

## 6. Resilience, quotas and degradation

Every upstream `HttpClient` gets the same handler chain, outermost first:

1. **Standard resilience handler** (`Microsoft.Extensions.Http.Resilience`):
   - per-attempt timeout = `TimeoutSeconds`;
   - total request timeout = 3 × attempt;
   - retries with exponential backoff and jitter on transient failures (5xx, 408, network errors, timeouts). **429 is not retried**, and neither is a spent budget or a 429 cooldown: they would not clear within the retry delays, and Open-Meteo's daily-limit `Retry-After` is hours long;
   - a circuit breaker with sampling over max(30 s, 2 × attempt).
2. **`UpstreamBudgetHandler`** (innermost):
   - counts every real attempt, including retries, against the upstream's `DailyBudget`;
   - uses an in-memory counter that resets at 00:00 UTC;
   - when the budget is spent, fails fast with `UpstreamBudgetExceededException`, which becomes 503 `upstream.quota_exhausted`;
   - after a 429, refuses further calls to that upstream until the limit resets (from `Retry-After`; else Open-Meteo's message: daily → next 00:00 UTC, hourly → next hour; else 1 minute), with the same exception.
   - Cache hits never reach it.

**Degradation matrix**

| Failure | `/routes/analyze` | `/summits/{id}/window` | `/fire/danger` | `/wildlife/species` | `/rescue/context` | `/briefings` |
| --- | --- | --- | --- | --- | --- | --- |
| Open-Meteo elevation | 503 | — | — | — | 200, `altM: null` | 503 (route needed) |
| Open-Meteo forecast | — | fresh last-good copy, else MET Norway (`forecast.reduced_detail`), else stale copy, else 503 | — | — | — | window `unavailable`, verdict `unknown` unless fire is extreme |
| openrouteservice | 503 (two-point mode only) | — | — | — | — | — (briefing takes a polyline) |
| EFFIS | — | factor `unknown` + warning | 200 `unavailable` | — | — | fire `degraded` |
| GBIF | — | — | — | no species + warning | — | wildlife `degraded` |
| Budget exhausted | 503 `quota_exhausted` | as above | as above | as above | as above | as above |

Unhandled upstream exceptions that escape a service (`HttpRequestException`, Polly timeouts) are mapped centrally to 503 ProblemDetails by `UpstreamExceptionHandler`.

---

## 7. Caching and offline

| Layer | Where | Key / scope | Lifetime |
| --- | --- | --- | --- |
| Elevation per route | BFF HybridCache (in-process L1) | `elev:{routeKey}` | `Cache:ElevationHours` (24 h) |
| Position elevation | BFF HybridCache | `pos-elev:{lat4}:{lon4}` | 24 h |
| ORS route | BFF HybridCache | `ors:{from}:{to}` | `Cache:RoutingHours` (24 h) |
| Forecast | BFF HybridCache | `fc:{lat4}:{lon4}:{alt}` | `Cache:ForecastMinutes` (60 min) |
| Last good forecast | BFF memory (`LastGoodForecasts`) | same key | 24 h, used only when the upstream fails |
| Fire danger | BFF HybridCache | `fire:{lat2}:{lon2}:{date}` | `Cache:FireMinutes` (180 min) |
| GBIF counts | BFF HybridCache | `gbif:area:{cell}:{size}` (all taxa) | `Cache:WildlifeDays` (7 days) |
| API responses | Browser, TanStack Query, persisted to IndexedDB | query key | in memory 1 day; persisted 1 day (`buster: v2`); per query: route 24 h, summits 1 h, window 15 min, wildlife 1 h, rescue 10 min, briefing 15 min |
| Current trip | Browser localStorage + URL fragment | `zlapi.trip` | until changed; past dates roll forward to today |
| Saved trips | Browser IndexedDB (Dexie) | trip id | until deleted; export/import as JSON |
| App shell | Service worker precache (Workbox) | build assets | until the next deploy (`skipWaiting`) |
| Basemap for saved trips | Cache Storage | PMTiles byte ranges for the trip's padded bbox (z8–14, ≤ 2,000 tiles) | until cleared |

There is no external cache server (D-03). After a restart the BFF cache is cold, and the daily budgets absorb the extra calls.

**Offline behaviour.** `/help` is precached and computes coordinate formats on the device (proj4, EGSA87 with the official TOWGS84 shift). When offline it shows the last saved rescue context. A saved briefing opens without network, including its map area if the basemap was installed when it was saved.

---

## 8. Reference data and the DataGen pipeline

```mermaid
flowchart LR
    OV["Overpass API<br/>(OSM)"] --> OSM["osm"]
    OME["Open-Meteo elevation"] --> OSM
    OSM --> P["summits · refuges · springs<br/>helipads · roadheads · manifest"]
    GB["GBIF species/match"] --> GT["gbif-taxa"] --> SP["species.json<br/>(taxon keys)"]
    OV --> FX["fixtures"] --> GPX["fixtures/gpx/*.gpx<br/>+ expected.json"]
    OME --> FX
    P & SP & GPX --> V["validate<br/>(JSON Schema 2020-12, ids, bbox,<br/>acceptance counts, cell rule)"]
```

- **Commands:** `dotnet run --project backend/tools/Zlapi.DataGen -- <osm|gbif-taxa|fixtures|validate|all>`, or `make data`. Flags:
  - `--offline-meteo`: build from the cache only;
  - `--plan`: show uncached DEM lookups;
  - `--refresh`: ignore the cache;
  - `--strict`: validation also fails on items pending the DEM.
- **No weather or climate data:** DataGen builds only places, species and fixtures. Forecasts and the seasonal outlook always come live from Open-Meteo (or MET Norway) at request time.
- **Determinism:** output is sorted by id, coordinates have 6 decimals, and formatting is stable. Two consecutive runs produce identical files.
- **Caching:** every network response is cached under `backend/tools/Zlapi.DataGen/.cache/` (gitignored), so runs are resumable.
- **Hand-authored content:** `species.json` and `herd-zones.geojson` are hand-authored and provisional (human gate H4). `scoring.json` and `grades.json` hold the provisional thresholds (gate H2).
- **Validation:** all files validate against `data/schemas/*.schema.json`. The BFF loader and the `Zlapi.ReferenceData.Tests` suite check them again.

**At runtime** the `ReferenceDataStore` holds:
- an STRtree per point kind, used for nearest-of-kind searches (verified against brute force);
- accent-insensitive Greek/Latin summit search (normalisation plus ELOT-743 transliteration);
- point-in-polygon lookups for species ranges and herd zones.

**Current contents:** see [§14](#14-known-limitations-and-pending-work) for what is still pending.

| File | Records |
| --- | --- |
| `summits.geojson` | 3,723 (51 featured) |
| `refuges.geojson` | 1,808 |
| `springs.geojson` | 5,274 |
| `helipads.geojson` | 386 |
| `roadheads.geojson` | 19,851 |
| `species.json` | 12 species (names, risk, advice, GBIF key; no ranges) |
| `herd-zones.geojson` | 9 zones (each ≥ one 5 × 5 km cell) |
| `fixtures/gpx` | 10 reference routes |

---

## 9. Configuration and secrets

Configuration comes **only** from `appsettings*.json` and environment variables (ADR-003). Environment variables use `__` as the section separator, for example `Upstreams__OpenRouteService__ApiKey`. Each section binds to a validated options class; invalid values stop startup.

| Section | Keys (defaults) |
| --- | --- |
| `Upstreams` | `UserAgent` (`zlapi-bff/0.1 (+…)`); per upstream: `BaseUrl`, `TimeoutSeconds` (OM 8, ORS 10, EFFIS 10, GBIF 8), `DailyBudget` (OM 8000, ORS 1500, others 0 = unlimited); ORS `Profile` (`foot-hiking`), `ApiKey` (empty) |
| `Cache` | `ForecastMinutes` 60, `ElevationHours` 24, `RoutingHours` 24, `FireMinutes` 180, `WildlifeDays` 7 |
| `RateLimits` | `AnalyzePerMinute` 10, `BriefingPerMinute` 10, `DefaultPerMinute` 120 |
| `Domain` | `SensitiveCellKm` 5 (≥ 5 enforced, D-10), `ForecastHorizonDays` 14, `StaleAfterHours` 6, `MaxUploadBytes` 2 MiB |
| `Briefing` | `WindowTimeoutSeconds` 15, `FireTimeoutSeconds` 12, `WildlifeTimeoutSeconds` 15, `RescueTimeoutSeconds` 10 |
| `ReferenceData` | `Path` (`data`; `/app/data` in the image) |
| `Features` | `CalibratedTimeModel` false |
| `Client` | `MapStyleUrl`, `SupportedLanguages` (`el`, `en`) |
| `Telemetry` | `OtlpEndpoint` (empty = no exporter) |

- **Development:** `appsettings.Development.json` points every upstream at WireMock on `http://localhost:9091`.
- **Secrets:** the only secret is the ORS key. Set it with `dotnet user-secrets` in development, or with an environment variable / `.env` file (see `.env.example`) for Docker. CI greps the repository and the built image for non-empty `ApiKey` values.
- **Frontend build-time setting (exception to ADR-003):** `VITE_ATRAPOS_URL` sets the Atrapos link on the Plan panel. Unset → `https://atrapos-1mgb.onrender.com/`; empty → the link is hidden; anything that is not an absolute http(s) URL → the default. Vite inlines it at build time, so it is not a BFF setting: in Docker it is the `VITE_ATRAPOS_URL` build arg, which Compose fills from `ATRAPOS_URL` in `.env`, and changing it needs a rebuild. It is a plain link (`target="_blank"`, `rel="noopener noreferrer"`); the browser fetches nothing from Atrapos (the logo is inline SVG), so D-08 and the CSP are unaffected.
- **Exposed to clients:** `/api/config` exposes only `Features`, `Client` and two `Domain` values. A test asserts that no `Upstreams` settings leak.

---

## 10. Security and privacy

- **Same origin, no CORS.** The SPA, the tiles and the API share one origin.
- **Response headers on every response:**
  - `Content-Security-Policy`: `default-src 'self'`; scripts from self only; `blob:` workers for MapLibre; `frame-ancestors 'none'`. It is relaxed only for `/scalar` and `/openapi` in Development.
  - `Strict-Transport-Security` (outside Development), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `Permissions-Policy` allowing geolocation for self only.
- **No accounts and no personal data.** No cookies beyond what's strictly necessary, and no analytics. The upstream `User-Agent` identifies the app, not the user.
- **Protected species (D-10):**
  - Wildlife and herd responses are keyed by ≥ 5 km EPSG:2100 grid cells, and the input point is never echoed.
  - GBIF is queried with the 3 × 3-cell polygon around the cell, never the point.
  - The UI enforces a zoom floor so a cell is never drawn smaller than about 40 px.
  - Tests cover this: a 10,000-point property test in the domain, and an endpoint test that checks the response doesn't contain the input coordinates.
- **Logging.** Request URLs carry coordinates, so framework request logs and HttpClient logs are kept below Information level. A log-sink test asserts that no Greek coordinate with more than two decimals is ever logged.
- **Abuse limits:** per-IP rate limits, a 2 MB body cap, a 50,000-point route cap, and server-side validation of every input against the Greece bbox.
- **Container:** non-root `aspnet:10.0-alpine` user, only the base `appsettings.json` shipped, and a `HEALTHCHECK` on `/health/ready`.

---

## 11. Observability

OpenTelemetry tracing and metrics are always collected in-process. An OTLP gRPC exporter is enabled when `Telemetry:OtlpEndpoint` is set.

| Signal | Source |
| --- | --- |
| HTTP server traces and metrics | ASP.NET Core instrumentation |
| Upstream latency (`http.client.request.duration` per host) | HttpClient instrumentation |
| `zlapi.cache.lookups` (tags `area`, `result=hit\|miss`) | `TrackedCache` wrapper around HybridCache |
| `zlapi.ratelimit.rejections` (tag `path`) | Rate limiter `OnRejected` |
| `zlapi.upstream.budget_rejections` (tag `upstream`) | `UpstreamBudgetHandler` |

Health: `/health` for liveness; `/health/ready` reports ready once reference data is loaded, with the summit and point counts.

---

## 12. Environments, build and deployment

| Environment | How | Upstreams | Data |
| --- | --- | --- | --- |
| **Frontend dev with mocks** | `cd frontend && VITE_MOCKS=1 pnpm dev` | MSW (contract examples) | n/a |
| **Full dev** | `make dev` (BFF on :5080 + Vite with `/api` proxy) | WireMock via `docker compose … up wiremock` | `data/` |
| **Docker, live** | `docker compose up --build` / `make up` → http://localhost:8080 | Real services (ORS key from `.env`) | baked into the image |
| **Docker, offline** | `make up-mock` | WireMock.Net 2.31.0 serving `backend/tests/wiremock` (synthetic elevation template, recorded forecast/EFFIS/GBIF, synthetic ORS) | baked into the image |
| **Production** | Deploy the `make docker` image (T-507, pending hosting decision H6) | Real services | baked into the image |

**Image build (multi-stage `Dockerfile`):**
1. `node:24-alpine` with pinned pnpm builds the SPA. The type check covers tests that import the contract examples. The optional `VITE_ATRAPOS_URL` build arg sets the Atrapos link (§9).
2. The .NET 10 SDK publishes the BFF.
3. The `aspnet:10.0-alpine` runtime gets ICU (for Greek normalisation) and tzdata (for `Europe/Athens`), the SPA in `wwwroot`, and `/data`.

The basemap is mounted at run time, never bundled: a Vite plugin also strips it from build output.

**CI** (`.github/workflows/ci.yml`):

| Job | Runs |
| --- | --- |
| `verify` | `make verify`, identical `CLAUDE.md`/`AGENTS.md`, secret grep |
| `e2e` | Playwright with MSW |
| `docker` | Builds the image, greps it for secrets, serves `/` and `/api/config` |
| nightly `e2e-real` | Playwright against the offline Docker stack |

`make verify` runs fully offline:
- `dotnet format`, build with warnings as errors, and all backend tests;
- `pnpm lint`/`typecheck`/`test`;
- contract regeneration plus a `git diff` drift check;
- DataGen `validate`.

---

## 13. Testing

| Layer | Scope | Count |
| --- | --- | --- |
| Domain | Golden values for every formula; EGSA87/UTM against PROJ 9.3; solar times against astral; the D-10 property test | 193 |
| Reference data | Schemas, ids, bbox, volumes, herd-zone cell rule; STRtree vs brute force (19,851 points); p95 latency | 52 (10 skipped: they await H3 reference times) |
| BFF integration | Every endpoint: happy path, 400, upstream timeout, upstream 5xx; budgets, rate limits, headers, metrics, coordinate-free logs, range requests, OpenAPI examples, route snapshot | 113 |
| Frontend unit | Every screen: loading, success, error, stale, climatology; trip hash sync; i18n completeness | 117 |
| End-to-end | Playwright per slice at 390 px and 1280 px, axe with zero serious/critical issues on every route, offline Help, A4 print | 129 (+1 desktop-only) |

Upstreams are never called from tests: the BFF tests use in-process WireMock and the frontend uses MSW.

---

## 14. Known limitations and pending work

- **Atrapos link is build-time.** `VITE_ATRAPOS_URL` is baked into the SPA, so changing it means rebuilding the image. Serving it at run time would mean adding it to the `Client` section of `/api/config`, which is a contract change (a `C-` task).
- **Open-Meteo quota.** The free tier (10,000 weighted calls/day per IP) is shared by the BFF and DataGen on the same machine. DataGen now stops at a per-run budget (`--om-budget=N`, default 3,000) so the app keeps most of it. Still pending, and resumable with `dotnet run --project backend/tools/Zlapi.DataGen -- all`:
  - DEM altitudes for 2,974 springs and all 19,851 road access points;
  - fixture ascent values.

  Meanwhile, unknown altitudes count as flat terrain in walking-time estimates. Trimming the provisional road-access definition (H5) would cut most of the backlog.
- **Elevation has no fallback.** Route analysis (and therefore briefings) still needs the Open-Meteo Elevation API; while it is unavailable, `/plan` returns 503.
- **Fire danger:** EFFIS publishes no point values, so fire is always `unavailable` until a supported source is approved ([spike](spikes/effis.md)).
- **openrouteservice:** needs an API key; the recorded response used offline is synthetic.
- **Human gates:**
  - H1: disclaimer wording;
  - H2: scoring, grades and briefing rules;
  - H3: reference times;
  - H4: species and herd content;
  - H5: rescue wording and road access;
  - H6: hosting and basemap budget;
  - H7: beta go / no-go.
- **Coverage tooling:** the allowed `coverlet.collector` does not work with Microsoft.Testing.Platform, so the 90 % domain coverage target can't be measured without a new dependency.
- **Mobile coverage:** not modelled (`coverage.status` is always `unknown`).
