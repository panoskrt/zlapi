# zlAPI Web — Agent-Executable Implementation Plan (v4)

> **Audience: AI coding agents** (and the humans supervising them).
> This document is the single source of truth. It holds fixed decisions, exact specs, a task graph with dependencies, file ownership, commands and machine-checkable acceptance criteria. An agent should be able to pick any task whose dependencies are done and finish it **without asking questions**, except at the explicit **human gates** (§10).

**Revision history:** v3 restructured for agent execution → **v4 gap fixes, implementation restarted from T-001** (see v4 change log below).

<details><summary><b>v4 change log</b> (2026-11-29)</summary>

Items marked **(proposed)** affect safety output. They're provisional until their human gate signs them off.

1. **Briefing verdict rule** added (§11.9). **(proposed, H2)**
2. **Turnaround rule** completed: descent time defined, plus a `turnaround_before_summit` warning (§11.9). **(proposed, H2)**
3. **"Worst cell" ranking** defined for wildlife and safety cells along a route (§11.9).
4. **Boundary values made consistent**: steepness bands are half-open `[lo, hi)`, so `gt40` is ≥ 40 % and matches the `exposed` rule. Verdict thresholds move into `scoring.json` → `verdict` (§11.3, §11.5, §8). **(proposed, H2)**
5. **Roadheads** are now OSM trailheads, parking near paths, and villages/hamlets, since `highway=trailhead` alone is sparse in Greece (§11.8, T-005). **(proposed, H5)**
6. **Rescue endpoint stays in-process**: reference points carry `altM` baked in by DataGen, and the client may send `alt`. There's at most one cached elevation call (§11.8, §12, T-303).
7. **`/api/places` dropped from v1** because nothing implemented it or had data for it. Moved to §17.
8. **Deployment task T-507** added (gated by H6). The phantom "T-004 deploy step" is removed.
9. **Dependencies**: `@fontsource/inter` and `@fontsource/jetbrains-mono` added to §7.3. `/report` (sightings) moved entirely to v2 (§17), which removes the need for an EXIF library.
10. **Headline and factor codes** now have an owner chain: T-203 defines them, and an FE test in T-205 checks that both locales cover them.
11. **Route files are parsed only on the client.** The server accepts `{polyline}` or `{from,to}` and no multipart. The client sends full resolution and stores the server's simplified polyline in the URL, so there's no client-side simplification (§11.1, §12, T-103, T-104).
12. **Upstream budgets** added (§12.3): in-memory daily call counters and `upstream.quota_exhausted` (T-002).
13. **Route length limit** stated as a product limit: ≤ 50 km, day-hike oriented (§1).
14. **Task board reset**: all tasks `[ ]`. The previous implementation is archived on the local branch `backup/pre-reset-2026-11-29`.
15. **Cross-reference fix**: §5.4 now points to §14.
16. **Makefile overlap resolved**: `make tiles` delegates to `scripts/tiles.sh`, which is owned by T-006 (§4, T-001, T-006).
17. **Leftovers of the v1 design removed**: the `Features:Sightings` flag and the FastAPI/Python references are gone; sightings live only in §17.
18. **EGSA87 example corrected** in §11.8: the v3 example was ~24 km off in X; PROJ 9.3 gives `X 360 258 · Y 4 438 068`.
19. **Execution mode for the v1 build**: all tasks are implemented on one branch, `agent/v1-implementation`, and reviewed together instead of one PR per task.

</details>

---

## 0. How agents use this document

### 0.1 Reading order

1. **§1–§4** (context, fixed decisions, architecture, repo layout): always.
2. **§5–§7** (conventions, commands, guardrails): always. T-001 copies them into `CLAUDE.md` / `AGENTS.md`.
3. The sections listed in your task's **Context** field.
4. Your task card in **§14**.

### 0.2 Task lifecycle (every task)

```
1. Pick a task in §14 whose status is [ ] and whose Depends-on tasks are all [x].
2. Create a branch:  agent/<TASK-ID>-<short-slug>      e.g. agent/T-102-time-models
3. Change ONLY paths listed in the task's "Owns" field (plus tests next to them).
   Read-only access to everything else.
4. Implement → add tests → run `make verify` (and `make e2e` for UI/QA tasks) until green.
5. Tick the task in §14:  [ ] → [x], and append " — PR #<n>" to the task title line.
6. Open a PR: title "<TASK-ID>: <title>", body = the task's Acceptance checklist with each item ticked,
   plus "Deviations:" (or "none") and "Follow-ups:" (or "none").
7. Never merge your own PR. Never push to main. Never force-push.
```

### 0.3 When to stop and escalate (don't guess)

Stop, open or update the PR as a draft, and write a line starting `ESCALATION:` when:
- the task hits a **human gate** (§10). Use `HUMAN-GATE: H<n> — <question>`;
- you need a **new dependency** not in §7.3;
- you need to **change a contract** (`contracts/`) outside a `C-` task. Propose a new `C-` task instead;
- the spec here contradicts itself or the code, **and** the ambiguity affects safety output (scores, grades, times, rescue estimates, species locations);
- `make verify` fails because of code your task doesn't own.

For non-safety ambiguity, pick the simplest option that meets the spec, note it under "Deviations:" in the PR, and continue.

---

## 1. Product context

A **React PWA + ASP.NET Core BFF** for hikers in the Greek mountains. It answers: *is this outing a good idea, and what should I know before I go?* There are four stages: **Plan** (route analysis), **Decide** (summit go / no-go), **Stay safe** (wildlife and herds), **Get help** (rescue context). A **Trip Briefing** combines all four for one route and one date.

- **Non-commercial** project. Free tiers of Open-Meteo and OpenRouteService are allowed. Attribution is mandatory.
- The **design is approved**: the "topo field guide" canvas (6 screens). Its tokens are in §8. The private canvas URL is in the README for humans. Agents must use §8 and §9, not the canvas.
- The output is **advisory only** and must never claim to replace official forecasts or emergency services.
- **Day-hike oriented.** A single analysed route is at most ~50 km (2,000 samples × 25 m). Multi-day treks are analysed one stage at a time.

---

## 2. Fixed decisions (non-negotiable)

Agents must not change these. To challenge one, write an ADR proposal in `docs/adr/` and escalate.

| ID | Decision |
| --- | --- |
| D-01 | Frontend: **React 19 + TypeScript (strict) + Vite**, pure SPA, package manager **pnpm** |
| D-02 | Backend: **ASP.NET Core on .NET 10 (LTS)**, Minimal APIs, acting as a **BFF** for this UI |
| D-03 | **No database of any kind in v1** (no SQL, NoSQL, Redis, SQLite, LiteDB, or files written at runtime) |
| D-04 | Persistent server data = **versioned reference files** in `/data`, read-only at runtime, loaded into memory at startup. **Weather and climate data are never reference files:** forecasts and the seasonal outlook always come live from Open-Meteo (or MET Norway) and are only cached in memory *(amended 2026-12-10)* |
| D-05 | Per-user data lives **only on the device** (IndexedDB/localStorage) or **in the URL**. No accounts, no sessions, no cookies besides strictly necessary ones |
| D-06 | Configuration = **`appsettings*.json` + environment variables** only. Secrets only via env vars (`dotnet user-secrets` in development) |
| D-07 | **Same origin**: the BFF serves the React build, map tiles and `/api/*`. No CORS in production |
| D-08 | The browser **never** calls third-party data APIs. Only the BFF does |
| D-09 | Contract-first: OpenAPI generated from the BFF at build time into `contracts/openapi.json`, with examples in `contracts/examples/`. The frontend client is generated from it |
| D-10 | Protected-species locations leave the server only as **≥5×5 km cells** (EGSA87 grid, §11.6) |
| D-11 | The server returns **codes, numbers and localized data text** (`{el,en}` from data files). UI chrome strings live in frontend i18n. The server never returns UI prose |
| D-12 | Sightings are **out of scope for v1**: no endpoint, no UI, no feature flag (§17) |
| D-13 | Languages: **Greek (`el`) and English (`en`)** from the first screen |
| D-14 | Toolchains: **.NET + Node only** (data generation is a .NET console tool) |

---

## 3. Architecture

```
Browser (React PWA) ──same origin──► Zlapi.Bff (ASP.NET Core, .NET 10)
                                       ├─ /                React build (wwwroot) + SPA fallback
                                       ├─ /tiles/*         PMTiles basemap (static, HTTP range)
                                       └─ /api/*           Minimal API endpoint groups
                                             ├─ Zlapi.Domain        pure C# (no I/O): models, scoring, geo maths
                                             ├─ Zlapi.ReferenceData in-memory datasets + STRtree indexes
                                             ├─ Zlapi.Integrations  typed HttpClients + resilience
                                             └─ HybridCache (L1 in-memory) + output cache + rate limiter
                                                    │
        Open-Meteo (forecast, elevation) · OpenRouteService (foot-hiking) · EFFIS (fire) · GBIF (occurrence counts)
```

Why there's a BFF: it protects shared upstream quotas through one cache, holds the ORS key, combines the briefing into one round trip, keeps the safety maths in one tested place, enforces D-10 on the server, turns upstream formats into UI-ready DTOs, and serves runtime config (`/api/config`).
It deliberately does **not** hold state, render HTML, or expose a public developer API in v1.

---

## 4. Repository layout (exact)

```
zlapi/
├─ CLAUDE.md                      agent rules (generated in T-001 from §5–§7); AGENTS.md is an identical copy
├─ PLAN.md                        this file
├─ README.md
├─ Makefile                       canonical commands (§6); long recipes delegate to scripts/
├─ scripts/                       per-target shell scripts (e.g. tiles.sh, owned by T-006)
├─ global.json                    pins the .NET 10 SDK (rollForward latestPatch)
├─ .editorconfig  .gitignore  .gitattributes
├─ Dockerfile                     multi-stage: pnpm build → dotnet publish → aspnet runtime
├─ docker-compose.yml             bff + wiremock (dev / e2e-real)
├─ .github/workflows/ci.yml
├─ .github/pull_request_template.md
├─ contracts/
│  ├─ openapi.json                generated by BFF build; committed; CI fails on drift
│  └─ examples/<operationId>.<case>.json   canonical example payloads (used by BE tests AND FE MSW)
├─ data/
│  ├─ schemas/*.schema.json       JSON Schemas for every data file
│  ├─ summits.geojson  refuges.geojson  springs.geojson  helipads.geojson  roadheads.geojson   (all points carry altM)
│  └─ species.json  herd-zones.geojson  scoring.json  grades.json
├─ fixtures/gpx/*.gpx             reference routes + expected.json (tolerances)
├─ docs/
│  ├─ adr/ADR-00N-*.md
│  └─ spikes/*.md
├─ backend/
│  ├─ Zlapi.sln
│  ├─ Directory.Build.props        net10.0, Nullable=enable, TreatWarningsAsErrors=true, AnalysisLevel=latest-recommended
│  ├─ Directory.Packages.props     Central Package Management (all versions here)
│  ├─ src/Zlapi.Bff/              Program.cs, Endpoints/<Module>Endpoints.cs, Options/, Dtos/
│  ├─ src/Zlapi.Domain/           Routes/, Weather/, Wildlife/, Rescue/, Geo/  (NO HttpClient, NO IO)
│  ├─ src/Zlapi.Integrations/     OpenMeteo/, OpenRouteService/, Effis/, Gbif/
│  ├─ src/Zlapi.ReferenceData/    loaders, models, spatial indexes
│  ├─ tools/Zlapi.DataGen/        console app: builds /data files from OSM/Overpass, GBIF, Open-Meteo elevation (no weather data)
│  ├─ tests/Zlapi.Domain.Tests/
│  ├─ tests/Zlapi.ReferenceData.Tests/   validates every /data file against data/schemas
│  ├─ tests/Zlapi.Bff.IntegrationTests/  WebApplicationFactory + WireMock.Net
│  └─ tests/wiremock/mappings/*.json     recorded upstream responses
└─ frontend/
   ├─ package.json  pnpm-lock.yaml  vite.config.ts  tsconfig.json  tailwind.config.ts
   ├─ src/app/                    router, providers, layout (header, tab bar)
   ├─ src/api/                    schema.d.ts (generated), client.ts
   ├─ src/features/<plan|summits|briefing|safety|help|saved|info>/
   ├─ src/components/             shared UI (Button, Card, Badge, StatTile, MapView, ElevationProfile…)
   ├─ src/lib/                    geo (polyline, proj4), offline (dexie), i18n
   ├─ src/locales/el.json  en.json
   ├─ src/mocks/                  MSW handlers (load contracts/examples)
   ├─ public/tiles/               gitignored; filled by `make tiles`
   └─ e2e/*.spec.ts               Playwright
```

---

## 5. Conventions

### 5.1 General
- **Conventional Commits** (`feat(be): …`, `fix(fe): …`, `test(domain): …`, `chore(ops): …`, `docs: …`). Commits reference the task ID in the body.
- One task = one PR. Keep PRs under ~800 changed lines excluding generated files and fixtures. Split if bigger and note the split in §14.
- Generated files (`contracts/openapi.json`, `frontend/src/api/schema.d.ts`) are committed and **never hand-edited**.
- Units: metres, km, km/h, °C, minutes. Field names carry the unit: `distanceKm`, `altM`, `gustKmh`, `tempC`, `durationMin`.
- Time: ISO-8601. Local times are in `Europe/Athens` and carry an offset.
- Coordinates in APIs: WGS84, `lat`/`lon` decimal degrees. GeoJSON is always `[lon, lat]`.

### 5.2 C#
- File-scoped namespaces, `sealed` by default, `record` for DTOs, `required` members, no `#nullable disable`.
- Endpoints: one static class per module, `MapGroup("/api/<module>")`, handlers return `Results<Ok<T>, ProblemHttpResult, …>`.
- Options: one class per config section under `Zlapi.Bff/Options`, bound with `BindConfiguration(...)`, `.ValidateDataAnnotations().ValidateOnStart()`.
- `Zlapi.Domain` is **pure**: no `HttpClient`, `IConfiguration`, file IO, `DateTime.Now` (inject `TimeProvider`), or logging.
- Errors: RFC 9457 `ProblemDetails` with an extension `code` (e.g. `route.too_large`, `upstream.unavailable`).
- Formatting: `dotnet format` must leave no diff.

### 5.3 TypeScript / React
- Strict TS, no `any` (use `unknown` + narrowing), no default exports except route modules.
- Server state only via TanStack Query hooks in `src/features/*/api.ts`, using the generated `openapi-fetch` client. No `fetch` elsewhere.
- Every user-visible string comes from `src/locales/{el,en}.json`. A missing key fails the i18n unit test.
- Accessibility: real `<button>`/`<a href>`/`<label>`, `aria-label` on icon-only buttons, touch targets ≥44 px, never colour alone (always a text label).
- Formatting: Prettier, ESLint (typescript-eslint strict, react-hooks, jsx-a11y). No warnings allowed.

### 5.4 Tests (minimums enforced in review)
| Layer | Requirement |
| --- | --- |
| `Zlapi.Domain` | ≥ 90 % line coverage. Golden-value tests for every formula in §11 |
| `Zlapi.ReferenceData` | Every file in `/data` validates against its schema. Ids are unique. Coordinates fall inside the Greece bbox `[19.3, 34.7, 29.7, 41.8]` |
| BFF endpoints | Integration test per endpoint: happy path, validation error (400), upstream timeout, upstream 5xx (→ degraded section or 503 ProblemDetails) |
| Contract | Each `contracts/examples/*.json` deserializes into its DTO, and the stub/real endpoint returns a payload that matches its schema |
| Frontend | Component tests for every screen (loading, success, error, stale states), i18n key completeness test |
| E2E | One Playwright spec per slice (milestones M1–M5 in §14), MSW mode in CI, plus a nightly `e2e-real` against docker-compose + WireMock |
| Accessibility | axe: zero `serious`/`critical` violations on every route |

---

## 6. Commands (`Makefile`, the only interface agents should use)

| Command | What it does | Network |
| --- | --- | --- |
| `make setup` | `corepack enable`, `pnpm install`, `dotnet restore`, `dotnet tool restore`, Playwright browsers | yes |
| `make dev` | BFF (`dotnet watch`, Development env, WireMock upstreams) + Vite dev server (proxy `/api`, `/tiles`) | no |
| `make verify` | **Definition-of-done gate:** `dotnet format --verify-no-changes`, `dotnet build` (warnings = errors), `dotnet test`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, contract drift check, data schema validation | no |
| `make contract` | Build BFF → regenerate `contracts/openapi.json` → regenerate `frontend/src/api/schema.d.ts` | no |
| `make e2e` | Playwright against Vite + MSW | no |
| `make e2e-real` | `docker compose up` (bff + wiremock) → Playwright against the real BFF | no |
| `make data` | Run `Zlapi.DataGen` to rebuild `/data` (Overpass, GBIF, Open-Meteo elevation) | **yes**, never in CI |
| `make tiles` | Download a pinned Protomaps build, extract the Greece bbox to `frontend/public/tiles/greece.pmtiles` with a pinned `pmtiles` CLI (checksum verified) | **yes** |
| `make docker` | Build the production image | yes |

`make verify` must pass **offline**. Tests never call real upstreams.

---

## 7. Guardrails

### 7.1 Never
- Commit secrets, `.env` files with values, or API keys. `appsettings*.json` keeps `"ApiKey": ""`.
- Add a database, ORM, cache server or runtime file writes (D-03).
- Call third-party APIs from the frontend (D-08), or from tests (use WireMock / MSW).
- Return or log exact coordinates of protected-species observations (D-10). Round coordinates in logs to 2 decimals.
- Put the user's personal data (email, name) in requests, headers or User-Agent strings. The upstream `User-Agent` is `zlapi-bff/<version> (+<repo url>)` from config.
- Hand-edit generated files, or edit files outside your task's **Owns** list (except to fix an import your change broke; note it in the PR).
- Change design tokens (§8), the scoring weights in `data/scoring.json`, grade thresholds in `data/grades.json`, or disclaimer text, except in the tasks that own them and through their human gates.
- Weaken a test to make it pass, or delete one without replacing it.

### 7.2 Always
- Show `meta.sources`/attribution wherever upstream data is displayed.
- Show the disclaimer next to any go / no-go score or rescue estimate.
- Treat upstream failure as normal: degrade the affected section and keep the rest of the response.
- Use `TimeProvider` and `CancellationToken` throughout the backend.

### 7.3 Allowed dependencies (pin the latest stable at install time; anything else → escalate)

**Backend:** `Microsoft.AspNetCore.OpenApi`, `Microsoft.Extensions.ApiDescription.Server`, `Scalar.AspNetCore` (Development only), `Microsoft.Extensions.Http.Resilience`, `Microsoft.Extensions.Caching.Hybrid`, `NetTopologySuite`, `NetTopologySuite.IO.GeoJSON4STJ`, `NetTopologySuite.IO.GPX`, `ProjNet`, `OpenTelemetry.Extensions.Hosting`, `OpenTelemetry.Instrumentation.AspNetCore`, `OpenTelemetry.Instrumentation.Http`, `OpenTelemetry.Exporter.OpenTelemetryProtocol`, `JsonSchema.Net` (tests + DataGen).
**Backend tests:** `xunit.v3`, `Shouldly`, `Microsoft.AspNetCore.Mvc.Testing`, `WireMock.Net`, `Verify.XunitV3`, `coverlet.collector`.
**Frontend:** `react`, `react-dom`, `react-router`, `@tanstack/react-query`, `@tanstack/react-query-persist-client`, `@tanstack/query-async-storage-persister`, `zustand`, `maplibre-gl`, `pmtiles`, `uplot`, `@tmcw/togeojson`, `@mapbox/polyline`, `proj4`, `react-hook-form`, `zod`, `@hookform/resolvers`, `i18next`, `react-i18next`, `tailwindcss`, `@radix-ui/react-*`, `dexie`, `openapi-fetch`, `@fontsource/inter`, `@fontsource/jetbrains-mono`.
**Frontend dev:** `vite`, `@vitejs/plugin-react`, `vite-plugin-pwa`, `typescript`, `openapi-typescript`, `vitest`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom`, `msw`, `@playwright/test`, `@axe-core/playwright`, `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`, `prettier`.
**Forbidden:** EF Core, Dapper, any DB driver (Npgsql, SqlClient, SQLite, MongoDB, LiteDB), StackExchange.Redis (v1), end-user auth libraries, analytics SDKs, axios, moment, lodash (use native).

---

## 8. Design tokens (from the approved canvas)

| Token | Value | Use |
| --- | --- | --- |
| `bg` | `#F3F4F0` | page background (limestone) |
| `surface` | `#FFFFFF` | cards, header, tab bar |
| `ink` / `ink-2` / `muted` | `#16201A` / `#3E4943` / `#55605A` | text levels (all ≥ 4.5:1 on `bg` and `surface`) |
| `line` / `line-strong` | `#D6DBD3` / `#C5CCC3` | borders |
| `accent` / `accent-hover` / `accent-soft` | `#155E4B` / `#0E4436` / `#E4EFEA` | primary buttons, active nav |
| `go` / `go-soft` / `go-text` | `#1B6E45` / `#E3F1E8` / `#145A37` | verdict GO, status ok |
| `caution` / `caution-soft` / `caution-text` | `#9A5B00` / `#FBEFD9` / `#6B3F00` | verdict CAUTION |
| `nogo` / `nogo-soft` / `nogo-text` | `#B42318` / `#FDE7E4` / `#8E1B12` | verdict NO-GO, status bad |
| `emergency` | `#C2410C` | Call 112 and the Help tab only |
| `steep-1..4` | `#B9D8C2`, `#E9B949`, `#D9621A`, `#7A1B12` (map line for band 1: `#7FB38F`) | steepness bands [0,10), [10,25), [25,40), ≥40 % |
| Help (dark) | bg `#0F1512`, surface `#18211C`, line `#2C3A32`, text `#F2F5F0`, muted `#A9B5AD`, accent text `#8FD3B6` | `/help` always uses the dark theme |
| Fonts | **Inter** 400/500/600/700/800 (UI), **JetBrains Mono** 400/500/600 (numbers, coordinates, times) | both cover Greek. Self-host via `@fontsource/inter` and `@fontsource/jetbrains-mono` (§7.3) |
| Radii | 8 (controls), 10 (buttons), 12 (cards), 14 (large panels), 999 (pills) | |
| Layout | desktop: header + `max-width: 1440px`, side panel `flex: 1 1 340px` + content `flex: 999 1 560px`; mobile: 390-wide reference, bottom tab bar 72 px (Plan · Decide · Safety · Help) | |

---

## 9. Screens (acceptance-level descriptions)

| Route | Must show (from the canvas) |
| --- | --- |
| `/plan` | Input toggle (file / two waypoints); file chip (name, points → simplified, km); 4 stat tiles (distance, ascent, max altitude, descent); time card (range + Naismith/Tobler/calibrated rows, breaks note); grade badge + reasons; steepness stacked bar + legend; exposed sections list; CTAs "Check summit window" and "Build trip briefing"; map with layer pills, route coloured by steepness, zoom/locate/3D buttons, steepness legend, attribution; elevation profile with a hover marker linked to the map; at the bottom of the panel, a link card to the companion Atrapos app (logo, title, one line; new tab; URL from `VITE_ATRAPOS_URL`, hidden when empty) |
| `/summits`, `/summits/:id` | Header (name, altitude, region, save button); 5-day date strip with verdict labels; verdict card (score ring, verdict text, headline); "Why this score" factor list (dot + text + value); hourly table at summit altitude (temp, wind, best-window highlight); disclaimer + freshness line |
| `/briefing` | Breadcrumb; title + meta; actions (copy link, print A4, save offline + size); advisory note; verdict banner; 4 stage cards (Plan, Decide, Stay safe, Get help); suggested schedule timeline with turnaround; sources footer |
| `/safety` | Location line; herd/sheepdog card (risk badge + three guidance bullets); species list (name + scientific name, risk badge, presence bar + text, guidance, protection); 5 km generalization note. No sightings CTA in v1 (D-12, §17) |
| `/help` | Dark theme; offline badge with "saved" time; large `tel:112` button; position card (decimal, DMS, ΕΓΣΑ87, altitude, accuracy, copy + `sms:` share); nearest list (refuge, water, helipad, road access: distance, bearing, time); signal + rough rescue time tiles |
| `/saved`, `/about`, `/data`, `/disclaimer` | Saved trips list (open / delete / export / import JSON); methodology; data sources and licences; disclaimer (text through H1) |

---

## 10. Human gates

Agents stop at these and ask with `HUMAN-GATE: H<n>`. They may finish everything else in the task using the **provisional values** given in §11, marked `"provisional": true` in data and responses.

| Gate | Decision a human must make | Blocks |
| --- | --- | --- |
| H1 | Disclaimer and advisory wording (el + en) | T-506 merge |
| H2 | Scoring weights and verdict thresholds (`scoring.json`), grade thresholds (`grades.json`), steepness band boundaries, the briefing verdict and turnaround rules (§11.9) | release of M2 (provisional values allowed until then) |
| H3 | Reference times for the 10 fixture routes (signposted or guidebook times) | T-106 tolerance assertions |
| H4 | Content review of `species.json` and `herd-zones.geojson` (ideally with an NGO or hiking club) | release of M4 |
| H5 | Rescue-time heuristic wording and numbers; the roadhead definition (§11.8) | release of M3 |
| H6 | Hosting target and domain; basemap size budget | T-507, T-006 |
| H7 | Beta go / no-go | M6 |

---

## 11. Domain specification (implement exactly in `Zlapi.Domain`)

### 11.1 Route preparation
1. **Server input** is a Google encoded polyline (precision 5) or two waypoints (routed through ORS foot-hiking). **Route files are parsed only on the client** (a Web Worker in T-104). It reads GPX (tracks, else routes), KML, or GeoJSON LineString/MultiLineString, concatenates the segments in order, and encodes every point at full resolution, without simplifying.
2. Reject if the request body is > `Domain:MaxUploadBytes` (2 MB) or the polyline decodes to > 50,000 points (`route.too_large`, 413), < 2 points (`route.too_short`, 422), or any point is outside the Greece bbox (`route.out_of_area`, 422).
3. Project to **EPSG:2100 (GGRS87 / Greek Grid)**, simplify with Douglas–Peucker **tolerance 5 m**, then resample at **25 m** spacing for elevation sampling. Max 2,000 samples (`route.too_long` beyond ~50 km).
4. Elevation: always from the DEM (**ignore GPX `<ele>`** in v1), via Open-Meteo Elevation in batches of 100. Smooth with a 3-point moving median.
5. `distanceKm` = sum of projected segment lengths. `ascentM`/`descentM` = cumulative climb counted only once it exceeds a **5 m hysteresis**.
6. `profile`: down-sample to ≤ 500 points `{km, altM, gradePct}`. `gradePct` = 100·Δh/Δx over a centred 100 m window.
7. `routeKey` = lowercase hex SHA-256 of the encoded simplified polyline. The response's `polyline` is that simplified polyline. Clients use it in share URLs and in briefing requests.
8. `cumulativeMin[]` (internal, not in the DTO): Tobler time at each sample, **scaled so its total equals `rangeMin[1]`** (the slower model). Used for schedule times in §11.9.

### 11.2 Time models (minutes; round display ranges to 5 min)
- **Naismith:** `t = 60 · (distanceKm / 5 + ascentM / 600)`.
- **Tobler:** for each 25 m segment with slope `s` = the centred 100 m window grade at the segment midpoint (the same grade as `gradePct`, as a fraction): `v = 6 · exp(−3.5 · |s + 0.05|)` km/h; `t = Σ 60 · Δx_km / v`. *(Revised 2026-11-29: the raw per-segment `Δh/Δx` is unusable on the ~90 m DEM, where one 25 m step can rise 50–70 m; it gave 12,000 min for Prionia → Mytikas against 290 min with the 100 m window.)*
- **Calibrated:** `null` unless `Features:CalibratedTimeModel=true`, then `t = a·Naismith + b·Tobler` with coefficients from `scoring.json` → `timeModel`.
- **Range:** `[min, max]` of the non-null models. Moving time only. The UI adds the breaks note.

### 11.3 Steepness, exposure, grade
- Bands on `|gradePct|` are half-open intervals: `lt10` = [0, 10), `10to25` = [10, 25), `25to40` = [25, 40), `gt40` = [40, ∞). The code name `gt40` is kept for contract stability. `steepness[].sharePct` = share of distance, summing to 100 ± 0.5.
- `segments`: consecutive samples in the same band merged into `{fromKm, toKm, band}`.
- `exposed` (v1 is terrain-only, provisional): a stretch of ≥ 100 m with |grade| ≥ 40 % → `{reason:"steep", severity:"high"}`; a stretch of ≥ 300 m with |grade| ≥ 30 % (not already high) → `{reason:"sustained_steep", severity:"caution"}`.
- **Grade** (provisional, H2), using `maxGrade100` = max |grade| over any 100 m window. The first matching row in `grades.json` wins:

  | Code | Rule |
  | --- | --- |
  | T5 | maxGrade100 ≥ 60 |
  | T4 | maxGrade100 ≥ 45, or (maxAltM ≥ 2,500 and maxGrade100 ≥ 30) |
  | T3 | maxGrade100 ≥ 30 |
  | T2 | maxGrade100 ≥ 15 |
  | T1 | otherwise |

  T6 is never assigned automatically. `grade.reasons` = codes such as `max_grade_100m`, `high_altitude`, `exposed_sections`.

### 11.4 Weather at a summit (summit window)
- Open-Meteo **forecast** with `latitude, longitude, elevation=<summit altM>` (statistical downscaling is done upstream, so **don't apply another lapse-rate correction** to these values), `timezone=Europe/Athens`, `forecast_days=16`. Hourly variables: `temperature_2m, wind_speed_10m, wind_gusts_10m, precipitation, precipitation_probability, weather_code, cape, freezing_level_height, visibility`, plus `wind_speed_700hPa, wind_speed_750hPa, geopotential_height_700hPa, geopotential_height_750hPa`.
- **Summit wind** (summit ≥ 2,000 m): `max(wind_speed_10m, linear interpolation of the 750/700 hPa wind at the summit altitude by geopotential height)`. Gusts: `max(wind_gusts_10m, summitWind × 1.4)`.
- **Wind chill** (Environment Canada), valid for T ≤ 10 °C and V ≥ 4.8 km/h, otherwise equal to T: `WC = 13.12 + 0.6215·T − 11.37·V^0.16 + 0.3965·T·V^0.16`.
- **Storm probability** per hour: `max(precipitation_probability if weather_code ∈ {95,96,99} else 0, cape ≥ 1000 ? 40 : cape ≥ 500 ? 20 : 0)`.
- **Lapse-rate function** (only for altitudes other than the summit, e.g. the refuge in a briefing): `T(z2) = T(z1) − 6.5 · (z2 − z1)/1000`.
- **Evaluation window:** 08:00–16:00 local on the summit page. In a briefing, from the estimated arrival at the highest point −2 h to +2 h.
- **Beyond the forecast horizon** (`Domain:ForecastHorizonDays`): `kind:"climatology"`, `score:null`, `verdict:"unknown"`, plus p10/p50/p90 of daily max temperature and max wind for the date ±7 days over 2005–2024, computed per request from the Open-Meteo archive read live at the summit's elevation (20 one-year requests, cached in memory for `Cache:ClimatologyDays`). Archive failure → `climatology:null` + warning `climatology.unavailable`, still 200.
- **Stale** if `now − forecastIssuedAt > Domain:StaleAfterHours` (default 6). The UI then greys out the score.

### 11.5 Go / no-go score (provisional weights in `data/scoring.json`, H2)

`score = clamp(100 − Σ penalties, 0, 100)`, where each factor uses its **worst hour** in the window:

| Factor code | caution → penalty | bad → penalty |
| --- | --- | --- |
| `freezing_level` | within 300 m above the summit → 10 | below the summit → 25 |
| `wind_chill` | < −10 °C → 15 | < −20 °C → 30 |
| `gusts` | > 50 km/h → 15 | > 70 km/h → 35 |
| `storm` | > 20 % → 20 | > 40 % → 40 |
| `fire` (EFFIS) | high → 10 | very high → 20, extreme → 40 |
| `visibility` | < 1,000 m → 5 | < 200 m → 15 |
| `precip` | > 1 mm/h → 5 | > 5 mm/h → 15 |

- **Hard stops** (verdict `no_go` whatever the score): storm > 50 %, or gusts > 90 km/h, or fire `extreme`.
- **Verdict:** thresholds come from `scoring.json` → `verdict` (provisional: `{ "go": 70, "caution": 45 }`). score ≥ `go` → `go`, score ≥ `caution` → `caution`, otherwise `no_go`. Scores are integers. A factor with no data → status `unknown`, penalty 0, and a `meta.warnings` code.
- **bestWindow:** the longest run of ≥ 2 consecutive hours with no factor at `bad`. Otherwise `null`.
- **headline:** a code such as `summit.marginal_ice_wind`, chosen by rule from the top two penalties (table in `scoring.json` → `headlines`). The text comes from frontend i18n (D-11). `scoring.json` is the single list of headline codes. A frontend unit test (T-205) reads it and fails if any headline or factor code lacks an `el` or `en` key.

### 11.6 Generalization (D-10)
- Grid: **EPSG:2100**, cell size `Domain:SensitiveCellKm` × 1000 m (default 5,000). `cellX = floor(x / size)`, `cellY = floor(y / size)`.
- Cell id: `E{cellX}N{cellY}` (e.g. `E76N887`). Polygon = the 4 corners transformed back to WGS84 and returned as GeoJSON.
- Every wildlife/safety response is keyed by cell, never by point. **Property test:** for 10,000 random points, every coordinate in the response is a cell corner.

### 11.7 Wildlife presence (v1)
*(Changed 2026-12-11: presence is live GBIF data; the hand-drawn `regions`, `altBandM`, `months` and `baseLikelihood` were removed.)*
`species.json` lists the species zlAPI can warn about (names, `gbifTaxonKey`, `risk`, `guidance`, `protection`); it says nothing about where they live.
For a cell, one GBIF request counts records since 2000 for every listed taxon inside the cell and its 8 neighbours (3 × 3 cells, about 15 × 15 km).
`p = 0` with no records, otherwise `p = min(1, 0.15 + 0.25 · log10(records))` (1 record → possible, 10 → likely, ≥ 159 → very likely). Month and altitude no longer affect presence.
If GBIF fails, no species are listed and `meta.warnings` gets `gbif.unavailable`.
Mapping: `< 0.15 unlikely`, `< 0.4 possible`, `< 0.7 likely`, otherwise `very_likely`. Species with `unlikely` are omitted. Sort by risk, then p.

### 11.8 Rescue context
- Nearest per kind (`refuge`, `water`, `helipad`, `roadhead`): STRtree k-NN on the projected grid, then exact haversine `distanceKm` and initial `bearingDeg`.
- **Roadheads** (provisional, H5) = the union of OSM `highway=trailhead`, `amenity=parking` within 200 m of a `highway=path|footway|track`, and `place=village|hamlet` nodes, deduplicated within 100 m. Each carries `source` ∈ `trailhead|parking|settlement`.
- **Altitudes:** every reference point stores `altM`, sampled from the Open-Meteo DEM by DataGen at build time. The position altitude is the request's `alt` if given. Otherwise it's one Open-Meteo elevation call, cached by coordinates rounded to 4 dp. If that call fails, `altM: null`, a flat-terrain estimate is used, and `meta.warnings` gets `rescue.altitude_unknown`.
- `estMinutes` = Tobler time for the straight line (altitudes at both ends) × **1.4** tortuosity, rounded to 5.
- `rescueEstimate.groundHours` (provisional, H5): `[1 + w, 2 + 1.5·w]`, where `w` = estMinutes to the nearest roadhead / 60, rounded to 0.5 h. `helicopter`: `"weather_dependent"` in daylight, `"unlikely_at_night"` after sunset (sunrise/sunset from the Open-Meteo daily data, otherwise `"weather_dependent"`).
- Coordinate formats: decimal with 5 dp (`40.08391, 22.36270`); DMS rounded to the nearest second (`40°05′02″N 22°21′46″E`); **EGSA87 / EPSG:2100** via ProjNet using the official WKT with TOWGS84 `-199.87,74.79,246.62,0,0,0,0` (`X 360 258 · Y 4 438 068` for the decimal example above, verified with PROJ 9.3; metres, grouped by spaces); UTM zone 34N or 35N by longitude. Golden tests: ≥ 5 points checked against values computed with PROJ and recorded in the test file.
- `coverage`: `{status:"unknown"}` in v1. `emergencyNumber`: `"112"`.

### 11.9 Briefing composition
Inputs: `{polyline, date, startTime, summitId?}`. Steps in parallel (`Task.WhenAll`, each with its own timeout from config): route analysis → (summit window for `summitId` or the highest point; fire at the highest point; wildlife + safety for up to 3 distinct cells along the route, worst first; rescue at the highest point).

**Times along the route** use `cumulativeMin` (§11.1 step 8): `arrival(km) = startTime + cumulativeMin(km)`.

**Worst cells:** sample the route every 1 km (plus its endpoints), map each sample to its §11.6 cell, and deduplicate. Rank the cells by:
1. the highest species risk in the cell, in the order `high` > `high_if_close` > `moderate` > `rockfall` > `low`;
2. then herd-zone risk (`high` > `moderate` > `low` > none);
3. then the highest `presenceScore`;
4. then the order along the route.

Keep the top 3.

**`schedule`** (provisional, H2):
- `start` at startTime.
- `refuge`: the nearest refuge within 300 m of the route, at its arrival time.
- `highest_point` at its arrival time.
- `turnaround` = the earlier of:
  - the start of the first `bad` hour − 30 min;
  - sunset − `descentMin` − 60 min, where `descentMin` = `cumulativeMin(end) − cumulativeMin(highest point)`.
- `sunset`.
- If `turnaround` is earlier than the `highest_point` arrival, add `briefing.turnaround_before_summit` to `meta.warnings`.

**`verdict`** (provisional, H2), evaluated in order:
1. `no_go` if `window.verdict` is `no_go` or `fire.level` is `extreme`;
2. `unknown` if the window section isn't `ok`, or `window.verdict` is `unknown`;
3. `caution` if `window.verdict` is `caution`, or `turnaround_before_summit` is set, or `fire.level` is `very_high`;
4. otherwise `go`.

`sections[name] ∈ ok | degraded | unavailable`. If route analysis fails, the whole request fails (422/503). Any other failure degrades only that section.

---

## 12. API contract (DTO shapes; agents turn these into C# records and OpenAPI)

Common: every response has `meta: Meta`. Errors are ProblemDetails with `code`.

```ts
type LocalizedText = { el: string; en: string };
type Meta = { dataUpdatedAt: string; sources: { name: string; url: string; licence: string }[];
              attribution: string; warnings: string[]; provisional: boolean };
type LatLon = { lat: number; lon: number };

// GET /api/config
type ClientConfig = { features: { calibratedTimeModel: boolean; offlineMapDownload: boolean };
  client: { mapStyleUrl: string; supportedLanguages: ("el"|"en")[]; forecastHorizonDays: number; staleAfterHours: number } };

// GET /api/summits?q=&bbox=minLon,minLat,maxLon,maxLat&featured=   ·   GET /api/summits/{id}
type SummitRef = { id: string /* slug e.g. "olympus-mytikas" */; names: LocalizedText; altM: number;
  lat: number; lon: number; region: LocalizedText; featured: boolean };
type SummitList = { items: SummitRef[]; meta: Meta };

// POST /api/routes/analyze   body (application/json): { polyline: string } | { from: LatLon; to: LatLon }
type Band = "lt10"|"10to25"|"25to40"|"gt40";
type RouteAnalysis = { routeKey: string; polyline: string; inputPoints: number; simplifiedPoints: number;
  distanceKm: number; ascentM: number; descentM: number; minAltM: number; maxAltM: number;
  profile: { km: number; altM: number; gradePct: number }[];
  time: { naismithMin: number; toblerMin: number; calibratedMin: number | null; rangeMin: [number, number] };
  steepness: { band: Band; sharePct: number }[]; segments: { fromKm: number; toKm: number; band: Band }[];
  exposed: { fromKm: number; toKm: number; reason: "steep"|"sustained_steep"; severity: "caution"|"high" }[];
  grade: { code: "T1"|"T2"|"T3"|"T4"|"T5"|"T6"; reasons: string[] }; meta: Meta };

// GET /api/summits/{id}/window?date=YYYY-MM-DD
type Status = "ok"|"caution"|"bad"|"unknown";
type SummitWindow = { summit: SummitRef; date: string; kind: "forecast"|"climatology";
  score: number | null; verdict: "go"|"caution"|"no_go"|"unknown"; headline: string;
  factors: { code: "freezing_level"|"wind_chill"|"gusts"|"storm"|"fire"|"visibility"|"precip";
             value: number | null; unit: string; status: Status; penalty: number }[];
  hourly: { time: string; tempC: number; windChillC: number; windKmh: number; gustKmh: number;
            precipMm: number; stormPct: number }[];
  bestWindow: { start: string; end: string } | null;
  climatology: { tempMaxC: [number, number, number]; windMaxKmh: [number, number, number] } | null; // p10,p50,p90
  forecastIssuedAt: string | null; stale: boolean; meta: Meta };

// GET /api/fire/danger?lat&lon&date
type FireDanger = { level: "very_low"|"low"|"moderate"|"high"|"very_high"|"extreme"|"unavailable"; fwi: number | null; meta: Meta };

// GET /api/wildlife/species?lat&lon&alt&month
type Cell = { id: string; sizeKm: number; polygon: GeoJSON.Polygon };
type SpeciesAtCell = { cell: Cell; species: { id: string; scientificName: string; names: LocalizedText;
  presence: "possible"|"likely"|"very_likely"; presenceScore: number;
  risk: "low"|"moderate"|"high"|"high_if_close"|"rockfall"; guidance: LocalizedText[];
  protection: string[]; gbifRecordsInCell: number | null }[]; meta: Meta };

// GET /api/safety/animals?lat&lon&month
type HerdSafety = { cell: Cell; herdZone: { active: boolean; risk: "low"|"moderate"|"high";
  season: { fromMonth: number; toMonth: number }; confidence: "low"|"medium"|"high" } | null;
  guidance: LocalizedText[]; meta: Meta };

// GET /api/rescue/context?lat&lon&alt   (alt optional, metres, e.g. from device geolocation)
type RescueContext = { position: LatLon & { altM: number | null; formats: { decimal: string; dms: string;
    egsa87: { x: number; y: number; text: string }; utm: { zone: string; e: number; n: number; text: string } } };
  nearest: { kind: "refuge"|"water"|"helipad"|"roadhead"; id: string; names: LocalizedText; distanceKm: number;
             bearingDeg: number; estMinutes: number; staffed: boolean | null }[];
  coverage: { status: "unknown" }; rescueEstimate: { groundHours: [number, number];
  helicopter: "weather_dependent"|"unlikely_at_night"; provisional: true }; emergencyNumber: "112"; meta: Meta };

// POST /api/briefings  body: { polyline: string; date: string; startTime: "HH:mm"; summitId?: string }
type Briefing = { route: RouteAnalysis; window: SummitWindow | null; fire: FireDanger;
  wildlife: SpeciesAtCell[]; safety: HerdSafety[]; rescue: RescueContext;
  schedule: { time: string; code: "start"|"refuge"|"highest_point"|"turnaround"|"sunset"; km: number | null }[];
  verdict: "go"|"caution"|"no_go"|"unknown";
  sections: Record<"window"|"fire"|"wildlife"|"safety"|"rescue", "ok"|"degraded"|"unavailable">; meta: Meta };
```

### 12.1 Configuration schema (`appsettings.json`; env vars override with `__`)

```jsonc
{
  "Upstreams": {
    "UserAgent": "zlapi-bff/0.1 (+https://example.invalid/zlapi)",
    "OpenMeteo":        { "BaseUrl": "https://api.open-meteo.com/v1/", "TimeoutSeconds": 8, "DailyBudget": 8000 },
    "OpenMeteoArchive": { "BaseUrl": "https://archive-api.open-meteo.com/v1/", "TimeoutSeconds": 10, "DailyBudget": 2000 },
    "OpenRouteService": { "BaseUrl": "https://api.heigit.org/openrouteservice/", "Profile": "foot-hiking", "ApiKey": "", "TimeoutSeconds": 10, "DailyBudget": 1500 },
    "Effis":            { "BaseUrl": "", "TimeoutSeconds": 10, "DailyBudget": 0 },          // filled by T-007 spike; 0 = unlimited
    "Gbif":             { "BaseUrl": "https://api.gbif.org/v1/", "TimeoutSeconds": 8, "DailyBudget": 0 }
  },
  "Cache":      { "ForecastMinutes": 60, "ClimatologyDays": 30, "ElevationHours": 24, "RoutingHours": 24, "FireMinutes": 180, "WildlifeDays": 7 },
  "RateLimits": { "AnalyzePerMinute": 10, "BriefingPerMinute": 10, "DefaultPerMinute": 120 },
  "Domain":     { "SensitiveCellKm": 5, "ForecastHorizonDays": 14, "StaleAfterHours": 6, "MaxUploadBytes": 2097152 },
  "ReferenceData": { "Path": "data" },
  "Features":   { "CalibratedTimeModel": false, "OfflineMapDownload": false },
  "Client":     { "MapStyleUrl": "/tiles/style.json", "SupportedLanguages": ["el", "en"] },
  "Telemetry":  { "OtlpEndpoint": "" }
}
```
`appsettings.Development.json` points every `BaseUrl` at WireMock (`http://localhost:9091/<name>/`). `/api/config` exposes only `Features`, `Client` and `Domain.ForecastHorizonDays`/`StaleAfterHours`.

### 12.2 Upstream reference (for Integrations and WireMock recordings)

| Upstream | Call |
| --- | --- |
| Open-Meteo forecast | `GET {OpenMeteo}/forecast?latitude&longitude&elevation&hourly=…&daily=sunrise,sunset&timezone=Europe/Athens&forecast_days=16` |
| Open-Meteo elevation | `GET {OpenMeteo}/elevation?latitude=a,b,…&longitude=a,b,…` (≤ 100 coordinates per call) |
| Open-Meteo archive (BFF, seasonal outlook) | `GET {OpenMeteoArchive}/archive?latitude&longitude&elevation&start_date&end_date&daily=temperature_2m_max,wind_speed_10m_max&timezone=Europe/Athens`, one request per year 2005–2024 covering the date ±7 days *(live since 2026-12-10; was DataGen)* |
| OpenRouteService | `POST {ORS}/v2/directions/foot-hiking/geojson`, header `Authorization: <ApiKey>`, body `{"coordinates":[[lon,lat],[lon,lat]]}` |
| GBIF | `GET {Gbif}/occurrence/search?taxonKey=<k1>&taxonKey=<k2>…&geometry=<WKT polygon of 3 × 3 cells>&year=2000,*&limit=0&facet=taxonKey&facetLimit=1000` → per-taxon counts from the `TAXON_KEY` facet, one request per cell *(since 2026-12-11; was one `count` request per taxon)*. Taxon keys are resolved by DataGen through `GET {Gbif}/species/match?name=<scientific name>` and stored in `species.json` (never hard-coded from memory) |
| EFFIS | Fire danger for a point and date. **Interface found by spike T-007** and documented in `docs/spikes/effis.md` |
| MET Norway (fallback) | `GET {MetNorway}/locationforecast/2.0/complete?lat&lon&altitude` (4 decimals; identifying User-Agent). Reduced-detail summit forecast used only when Open-Meteo fails; see docs/architecture.md §5.2.1. *(Added 2026-11-29.)* |

### 12.3 Upstream budgets

The free tiers have daily limits. **T-007 confirms the current figures** in `docs/spikes/quotas.md` and adjusts the `DailyBudget` defaults to about 80 % of each limit.

- **Cost per request:** an uncached route analysis costs up to 20 Open-Meteo elevation calls (2,000 samples ÷ 100 per call), plus 1 ORS call in waypoint mode. A briefing adds 1–2 forecast calls.
- **Budget handler:** every typed HttpClient has an `UpstreamBudget` delegating handler with an in-memory counter per upstream, reset at 00:00 UTC. `DailyBudget: 0` means unlimited.
- **When a budget is exhausted:** the call fails fast with `UpstreamBudgetExceeded`. That maps to `503 upstream.quota_exhausted`, or to a degraded section inside a briefing. Cache hits never count against the budget.
- **Metrics:** calls and remaining budget are exported per upstream (T-505).

---

## 13. Lanes and file ownership (for parallel agents)

| Lane | Agent focus | Owns (write access) |
| --- | --- | --- |
| **OPS** | repo, CI, Docker, Makefile, deploy | root files, `.github/`, `Dockerfile`, `docker-compose.yml`, `docs/adr/`, `docs/deploy.md`, `scripts/` (except `scripts/tiles.sh`, owned by T-006) |
| **CONTRACT** | DTOs, stub endpoints, examples, generated client | `backend/src/Zlapi.Bff/Dtos/`, endpoint **stubs**, `contracts/`, `frontend/src/api/` |
| **DOMAIN** | pure algorithms in §11 | `backend/src/Zlapi.Domain/`, `backend/tests/Zlapi.Domain.Tests/` |
| **BE** | endpoints, integrations, config, caching | `backend/src/Zlapi.Bff/` (except Dtos), `backend/src/Zlapi.Integrations/`, `backend/src/Zlapi.ReferenceData/`, `backend/tests/Zlapi.Bff.IntegrationTests/`, `backend/tests/wiremock/` |
| **DATA** | DataGen tool, reference files, fixtures | `backend/tools/Zlapi.DataGen/`, `data/`, `fixtures/`, `backend/tests/Zlapi.ReferenceData.Tests/` |
| **FE** | screens, components, offline | `frontend/src/` (except `api/`), `frontend/public/` (except tiles), `frontend/*.config.*` |
| **QA** | Playwright, axe, Lighthouse, load test | `frontend/e2e/`, `tools/k6/` |
| **REVIEW** | reviews PRs against this plan; no feature code | comments only |

Rule: two agents may run at the same time only if their **Owns** sets for the tasks they hold don't overlap. Tasks in the same milestone but different lanes are designed to be parallel.

---

## 14. Task board

Legend: `[ ]` todo · `[x]` done. **Dep** = tasks that must be `[x]` first. **AC** = acceptance criteria. Every task also needs `make verify` green (global DoD, §15).

### M0 — Foundations

- [ ] **T-001 · OPS · Repository bootstrap** — Dep: none
  Context: §4–§7. Owns: root files, `docs/adr/`, `.github/pull_request_template.md`.
  Do: ensure a git repo; folder skeleton from §4; `.editorconfig`, `.gitignore` (bin/obj/node_modules/dist/`public/tiles`/.env*/TestResults), `.gitattributes`; `global.json` pinning the .NET 10 SDK; `Makefile` with every target from §6 (unimplemented ones print `TODO <task>` and exit 0; `tiles` calls `scripts/tiles.sh`, a placeholder that prints `TODO T-006`); `CLAUDE.md` = §0.2, §0.3, §5, §6, §7 copied verbatim plus a link to PLAN.md; `AGENTS.md` = identical copy; ADR-001 Same-origin .NET BFF, ADR-002 No database in v1, ADR-003 Configuration via appsettings and env vars; PR template mirroring §0.2 step 6.
  AC: ☐ tree matches §4 (empty dirs hold `.gitkeep`) ☐ `make help` lists all targets ☐ CLAUDE.md and AGENTS.md are identical (CI check added in T-004).

- [ ] **T-002 · BE · Backend skeleton** — Dep: T-001
  Context: §2, §3, §5.2, §12.1. Owns: `backend/` (all projects created; Domain/Integrations/ReferenceData left empty apart from placeholders).
  Do: solution + 4 src projects + DataGen + 3 test projects; `Directory.Build.props`, `Directory.Packages.props`; `Program.cs` with: typed Options for every §12.1 section (validated on start), ProblemDetails, built-in OpenAPI with **build-time generation to `contracts/openapi.json`** (`Microsoft.Extensions.ApiDescription.Server`), Scalar in Development, rate limiter policies (`analyze`, `briefing`, default), HybridCache, output cache, static files from `wwwroot` with SPA fallback for non-`/api` paths, `/health` + `/health/ready`, `GET /api/config`, OpenTelemetry (exporter only if `Telemetry:OtlpEndpoint` is set), typed HttpClient registration with the standard resilience handler, the `User-Agent` from config, and the `UpstreamBudget` handler (§12.3); `.config/dotnet-tools.json` if any local tools are needed.
  AC: ☐ `dotnet test` passes, including an integration test for `/api/config` that matches the §12 shape and contains no `Upstreams` keys ☐ budget handler test: the call after the budget fails fast with `upstream.quota_exhausted`, and the counter resets at 00:00 UTC (fake `TimeProvider`) ☐ app fails to start when `Domain:SensitiveCellKm=0` (test) ☐ `GET /some/client/route` returns index.html (test) ☐ `contracts/openapi.json` is produced by `make contract`.

- [ ] **T-003 · FE · Frontend skeleton** — Dep: T-001
  Context: §5.3, §8, §9. Owns: `frontend/`.
  Do: Vite + React + TS strict; React Router with every route from §9 rendering a placeholder; layout: desktop header (logo, nav, ΕΛ/EN toggle) + mobile bottom tab bar (72 px); Tailwind config with **every token in §8**; self-hosted Inter + JetBrains Mono; i18next with `el.json`/`en.json` + key-completeness test; TanStack Query provider with IndexedDB persistence; MSW wired (browser in dev when `VITE_MOCKS=1`, node in tests) loading `contracts/examples`; `src/api/client.ts` (openapi-fetch, base `/api`); Vite proxy `/api` and `/tiles` → `http://localhost:5080`; ESLint/Prettier; Vitest; Playwright config with a smoke test (each route renders, axe clean).
  AC: ☐ `pnpm lint && pnpm typecheck && pnpm test` green ☐ `make e2e` smoke passes ☐ switching language changes the nav labels (test) ☐ tab bar visible at 390 px, header nav visible at 1280 px (Playwright).

- [ ] **T-004 · OPS · CI, Docker, compose** — Dep: T-002, T-003
  Context: §6. Owns: `.github/workflows/`, `Dockerfile`, `docker-compose.yml`, `Makefile`.
  Do: CI jobs: verify (backend + frontend + contract drift `git diff --exit-code contracts/ frontend/src/api/` after `make contract`, CLAUDE.md == AGENTS.md), e2e (MSW), docker build; nightly `e2e-real`. Multi-stage Dockerfile copying `frontend/dist` → `wwwroot` and `data/` into the image, running as non-root on port 8080, with a HEALTHCHECK. Compose: `bff` + `wiremock` (mounting `backend/tests/wiremock`).
  AC: ☐ CI green on the PR ☐ `make docker && docker run` serves `/` and `/api/config` ☐ image contains no `appsettings.*.json` secrets (CI grep for `ApiKey": "[^"]`).

- [ ] **T-005 · DATA · Reference-data pipeline (OSM)** — Dep: T-002
  Context: §11.8, §12.2. Owns: `backend/tools/Zlapi.DataGen/`, `data/`, `backend/tests/Zlapi.ReferenceData.Tests/`.
  Do: JSON Schemas for every data file in §4; a DataGen command `osm` that queries Overpass for Greece (`area["ISO3166-1"="GR"]`) and writes: `summits.geojson` (`natural=peak` with `name` and `ele`; id = slug of the Latin name + region; `names.el/en` from `name`/`name:el`/`name:en`; `featured=false`), `refuges.geojson` (`tourism=alpine_hut`, `amenity=shelter`; `staffed` from `tourism=alpine_hut`), `springs.geojson` (`natural=spring`, `amenity=drinking_water`), `helipads.geojson` (`aeroway=helipad`), `roadheads.geojson` (the §11.8 roadhead definition, with `source`). Then sample `altM` for every point from the Open-Meteo elevation API in batches of 100 (summits keep OSM `ele` as `altM` and also store `demAltM`). Deterministic output (sorted, 6 dp). Commit the generated files. ReferenceData.Tests validate schemas, unique ids, bbox and non-null `altM`.
  AC: ☐ `make data` regenerates byte-identical files when run twice in a row (assuming OSM hasn't changed) ☐ ≥ 500 summits, ≥ 50 refuges, ≥ 1,000 roadheads ☐ `mytikas`/`olympus` summit present with altM within 2,900–2,920 ☐ schema tests green.

- [ ] **T-006 · FE · Basemap** — Dep: T-003 · Human gate: H6 (size budget)
  Context: §3, §8. Owns: `frontend/src/components/MapView/`, `frontend/public/tiles/style.json`, `scripts/tiles.sh`.
  Do: `scripts/tiles.sh`, called by `make tiles` (pinned Protomaps build URL + pinned pmtiles CLI version + sha256 check, bbox `19.3,34.7,29.7,41.8`, maxzoom 15); a light topo-style `style.json` using the §8 palette with hillshade if available in the build; a `MapView` component (MapLibre + pmtiles protocol) with zoom/locate/3D controls, an attribution slot and a layer API (`addRoute(segments)`, `addPoints(kind, features)`, `addCells(polygons)`). In tests, MapLibre is mocked.
  AC: ☐ map renders Greece locally after `make tiles` (manual screenshot attached to the PR) ☐ component tests for the layer API ☐ attribution "© OpenStreetMap contributors" always visible.

- [ ] **T-007 · BE · Upstream spikes + WireMock recordings** — Dep: T-002
  Context: §11.4, §12.2. Owns: `docs/spikes/`, `backend/tests/wiremock/`, `Upstreams:Effis` defaults.
  Do: (a) EFFIS: find a documented way to get the fire danger class (and FWI if possible) for a point and date; write `docs/spikes/effis.md` with request/response examples and the chosen approach; if no reliable point API exists, document the fallback `level:"unavailable"` + link. (b) Open-Meteo forecast with the variables in §11.4 for Mytikas, and elevation for 100 points. (c) ORS foot-hiking Prionia → Refuge A. (d) GBIF species match + count for *Ursus arctos* in one cell. (e) Confirm each upstream's current free-tier limits and terms, and write `docs/spikes/quotas.md` with links. Propose `DailyBudget` defaults (§12.3) as a PR note for T-002/BE to apply. Save each **recorded** response as a WireMock mapping, including a timeout case and a 503 case per upstream.
  AC: ☐ `docs/spikes/effis.md` gives a clear recommendation ☐ `docs/spikes/quotas.md` lists the limits with source links and a retrieval date ☐ ≥ 4 upstreams × (ok, timeout, 503) mappings ☐ no API key in any recording.

### M1 — Plan (route analysis)

- [ ] **C-101 · CONTRACT · Routes contract** — Dep: T-002, T-003
  Owns: `Zlapi.Bff/Dtos/Routes*`, stub `POST /api/routes/analyze` returning `contracts/examples/routes-analyze.ok.json`, `contracts/examples/routes-analyze.*.json` (ok, too_large problem), generated client.
  AC: ☐ example passes OpenAPI schema validation in a BE test ☐ `make contract` committed ☐ an MSW handler serves the same example.

- [ ] **T-102 · DOMAIN · Route maths** — Dep: T-002
  Context: §11.1–§11.3. Owns: `Zlapi.Domain/Routes/`, `Zlapi.Domain/Geo/` (projection helpers), tests.
  AC: ☐ golden tests: Naismith (10 km, +600 m → 180 min), Tobler on flat ground (5.036 km/h ±0.01), Tobler on −5 % (6.000 km/h) ☐ hysteresis test ☐ band shares sum to 100 ± 0.5 ☐ grade table tests per row ☐ coverage ≥ 90 %.

- [ ] **T-103 · BE · Route analysis endpoint** — Dep: C-101, T-102, T-007
  Context: §11.1, §12. Owns: `Zlapi.Integrations/OpenMeteo` (elevation), `Zlapi.Integrations/OpenRouteService`, `Zlapi.Bff/Endpoints/RoutesEndpoints.cs`, integration tests.
  Do: accept a polyline or waypoints (JSON only, no multipart), call Domain, batch elevation calls, ORS for waypoints, cache by `routeKey` (and waypoint pair), rate-limit policy `analyze`, body size limit.
  AC: ☐ integration tests: polyline ok (encoded from a fixture GPX in test code), waypoints ok (ORS stub), too_large 413/`route.too_large`, out_of_area 422, elevation 503 → 503 `upstream.unavailable` ☐ the response for fixture `olympus-prionia-mytikas.gpx` matches the snapshot (Verify).

- [ ] **T-104 · FE · /plan screen** — Dep: C-101, T-006
  Context: §9 `/plan`, §8. Owns: `frontend/src/features/plan/`, shared components it introduces (`StatTile`, `ElevationProfile`, `SteepnessBar`, `Badge`).
  Do: GPX/KML/GeoJSON drop zone parsed in a Web Worker (togeojson) → a full-resolution encoded polyline is posted (no client-side simplification); two-waypoint mode by map clicks; every element listed in §9; profile ↔ map hover sync; route state stored in the URL fragment as the **server-returned simplified** polyline (`#r=<polyline>`).
  AC: ☐ component tests for loading/success/error ☐ hovering the profile moves the map marker (test via the MapView mock) ☐ reloading the URL restores the analysis ☐ axe clean.

- [ ] **T-105 · QA · E2E Plan** — Dep: T-104
  Owns: `frontend/e2e/plan.spec.ts`. AC: ☐ upload fixture → stats, time range, grade, exposed list visible ☐ waypoint mode works ☐ mobile (390 px) and desktop (1280 px) projects.

- [ ] **T-106 · DATA · Reference routes** — Dep: T-005 · Human gate: H3
  Owns: `fixtures/gpx/`. Do: 10 GPX files from OSM hiking-route relations (Olympus Prionia–Mytikas, Vikos gorge, Astraka–Gamila, Taygetus from Pigadia, 6 × E4 stages), plus `expected.json` with `{distanceKm, ascentM}` derived from OSM/DEM and `referenceTimeMin: null` until H3. A BE test asserts `rangeMin` contains `referenceTimeMin ± 15 %` when it is set.
  AC: ☐ 10 fixtures + expected.json ☐ test skips (not fails) while `referenceTimeMin` is null.

### M2 — Decide (summit window + fire)

- [ ] **C-201 · CONTRACT · Summits, window, fire** — Dep: C-101
  Owns: DTOs + stubs + examples for `GET /api/summits`, `/api/summits/{id}`, `/api/summits/{id}/window` (go, caution, no_go, climatology, stale), `/api/fire/danger`. AC: as C-101.

- [ ] **T-202 · DATA · Featured summits** — Dep: T-005
  Owns: `data/summits.geojson` (featured flags). *(2026-12-10: the precomputed `data/climatology/` and DataGen `climatology` command were removed; the seasonal outlook is computed live by the BFF from the Open-Meteo archive, see §11.)*
  Do: mark ~50 well-known summits `featured=true` (Olympus, Smolikas, Gramos, Tymfi/Gamila, Astraka, Parnassos, Giona, Vardousia, Taygetus, Psiloritis, Lefka Ori/Pachnes, Dirfi, Kaimaktsalan, Falakro, Athos, etc.).
  AC: ☐ ≥ 40 featured ☐ deterministic output.

- [ ] **T-203 · DOMAIN · Weather + scoring** — Dep: T-102
  Context: §11.4, §11.5. Owns: `Zlapi.Domain/Weather/`, `data/scoring.json` (provisional, `"provisional": true`), tests.
  AC: ☐ wind-chill golden values (T=−5, V=30 → −13.0 ±0.1; T=12 → 12) ☐ pressure-level interpolation test ☐ every penalty row and hard stop tested ☐ verdict thresholds read from `scoring.json` → `verdict`, with boundary tests at 70/69 and 45/44 ☐ bestWindow tests ☐ stale logic with a fake `TimeProvider` ☐ `scoring.json` → `headlines` lists every headline code the rules can produce (test).

- [ ] **T-204 · BE · Summits, window, fire endpoints** — Dep: C-201, T-203, T-202, T-007
  Owns: `Zlapi.Integrations/OpenMeteo` (forecast, archive), `Zlapi.Integrations/Effis`, `Zlapi.ReferenceData` (summits), endpoints, tests.
  AC: ☐ summits search by Greek and Latin names (accent-insensitive: "Μύτικας", "mytikas") ☐ window uses `elevation` = summit altitude (WireMock request matcher) ☐ beyond the horizon → climatology from live archive requests (archive failure → `climatology.unavailable`, still 200) ☐ EFFIS failure → factor `unknown` + warning, still 200 ☐ cache hit on the second call (test via a counter on the WireMock mapping).

- [ ] **T-205 · FE · Summits screens** — Dep: C-201
  Owns: `frontend/src/features/summits/`. AC: ☐ all §9 elements ☐ stale state greys out the score and shows a "forecast is old" message ☐ climatology state shows "seasonal outlook" and no score ☐ verdict always has text, not only colour ☐ date strip limited to `forecastHorizonDays` (+ climatology beyond) ☐ i18n test: every headline and factor code in `data/scoring.json` has `el` and `en` keys.

- [ ] **T-206 · QA · E2E Decide** — Dep: T-205. Owns: `frontend/e2e/summits.spec.ts`. AC: ☐ search → open Mytikas → switch date → factors update ☐ stale and climatology variants via MSW scenarios.

### M3 — Get help (rescue, offline)

- [ ] **C-301 · CONTRACT · Rescue** — Dep: C-101. AC: as C-101 (examples: day, night).

- [ ] **T-302 · DOMAIN · Rescue + coordinates** — Dep: T-102
  Context: §11.8. Owns: `Zlapi.Domain/Rescue/`, `Zlapi.Domain/Geo/Coordinates*`, tests.
  AC: ☐ ≥ 5 EGSA87 and UTM golden points (values recorded from PROJ in the test file with their source command) ☐ DMS formatting incl. rounding at 59.5″ ☐ bearing tests ☐ groundHours formula tests.

- [ ] **T-303 · BE · Rescue endpoint** — Dep: C-301, T-302, T-005
  Owns: `Zlapi.ReferenceData` (points + STRtree), endpoint, a position-elevation lookup using the existing OpenMeteo elevation client (read-only use; no changes to it), tests. AC: ☐ nearest-of-each-kind correct against brute force for 1,000 random points (test) ☐ p95 < 20 ms in-process for 1,000 calls **with `alt` supplied** (benchmark test, skipped in CI if flaky) ☐ without `alt`: one cached elevation call; elevation 503 → `altM:null` + `rescue.altitude_unknown`, still 200.

- [ ] **T-304 · FE · /help + /saved + offline** — Dep: C-301, T-104
  Owns: `frontend/src/features/help/`, `frontend/src/features/saved/`, `frontend/src/lib/offline/`, PWA config.
  Do: dark theme; geolocation with accuracy; coordinate formats computed on the client too (proj4) so they work offline; `tel:112`, `sms:` prefilled with coordinates; last rescue context cached per saved trip in Dexie; precache the app shell + `/help`; `navigator.storage.persist()` request; export/import saved trips as JSON.
  AC: ☐ all §9 elements ☐ with the network offline, `/help` loads and shows coordinates + the last saved context (Playwright `context.setOffline(true)`) ☐ SMS body contains decimal + EGSA87.

- [ ] **T-305 · QA · E2E Help/offline** — Dep: T-304. Owns: `frontend/e2e/help.spec.ts`. AC: ☐ offline scenario ☐ geolocation mocked ☐ axe clean in dark theme.

### M4 — Stay safe (wildlife + herds)

- [ ] **C-401 · CONTRACT · Wildlife + safety** — Dep: C-101. AC: as C-101.

- [ ] **T-402 · DATA · Species and herd zones** — Dep: T-005 · Human gate: H4
  Owns: `data/species.json`, `data/herd-zones.geojson`, DataGen command `gbif-taxa`.
  Do: species from the proposal (brown bear, wolf, red fox, golden jackal, wildcat, chamois, kri-kri, wild goat, wild boar, golden eagle, griffon/Egyptian vulture, *Vipera ammodytes*) with coarse regions, altitude bands, months, baseLikelihood, risk, guidance `{el,en}`, protection status; GBIF taxon keys resolved through the species-match API; herd zones as a handful of coarse, **hand-drawn ≥5 km** polygons for known summer pastures (Pindus, Tymfi, Smolikas, Olympus foothills) with `confidence:"low"`. Everything `"provisional": true`.
  AC: ☐ schema-valid ☐ every guidance text has both languages ☐ no polygon smaller than one 5 km cell (test).

- [ ] **T-403 · DOMAIN · Generalization + presence** — Dep: T-102
  Context: §11.6, §11.7. Owns: `Zlapi.Domain/Wildlife/`, tests. AC: ☐ the 10,000-point property test from §11.6 ☐ presence mapping tests ☐ altitude decay tests.

- [ ] **T-404 · BE · Wildlife + safety endpoints** — Dep: C-401, T-403, T-402, T-007
  Owns: `Zlapi.Integrations/Gbif`, endpoints, tests. AC: ☐ responses contain only cell geometry (assert no input lat/lon echoed back) ☐ GBIF down → `gbifRecordsInCell:null` + warning, still 200 ☐ cache keyed by cell + month.

- [ ] **T-405 · FE · /safety + map layers** — Dep: C-401, T-006
  Owns: `frontend/src/features/safety/`, wildlife/herd layers for MapView. AC: ☐ all §9 elements ☐ the wildlife layer caps max zoom so a cell is never shown smaller than ~40 px.

- [ ] **T-406 · QA · E2E Safety** — Dep: T-405. Owns: `frontend/e2e/safety.spec.ts`.

### M5 — Briefing, info pages, hardening

- [ ] **C-501 · CONTRACT · Briefing** — Dep: C-201, C-301, C-401. AC: as C-101 (examples: all ok; fire degraded).

- [ ] **T-502 · BE · Briefing composition** — Dep: C-501, T-103, T-204, T-303, T-404
  Context: §11.9. Owns: `Zlapi.Bff/Endpoints/BriefingsEndpoints.cs`, a composition service, tests.
  AC: ☐ parallel execution (total time ≈ the slowest stub delay, test with WireMock delays) ☐ each section's failure → `degraded`/`unavailable` and the rest still 200 ☐ route failure → 422/503 ☐ turnaround rule tests, including `turnaround_before_summit` ☐ verdict rule tests for each branch of §11.9 ☐ worst-cell ranking test (ties broken by order along the route).

- [ ] **T-503 · FE · /briefing** — Dep: C-501, T-104, T-205, T-304, T-405
  Owns: `frontend/src/features/briefing/`, print CSS. AC: ☐ all §9 elements ☐ shareable URL `#r=<polyline>&d=<date>&t=<HH:mm>` reproduces the briefing ☐ "Save offline" stores briefing + rescue context + a tile area (size shown before saving) ☐ print preview fits one A4 page (Playwright PDF, 1 page).

- [ ] **T-504 · QA · Quality gates** — Dep: T-503
  Owns: `frontend/e2e/a11y.spec.ts`, `frontend/e2e/briefing.spec.ts`, Lighthouse CI config, `tools/k6/`.
  AC: ☐ axe on every route ☐ Lighthouse: performance ≥ 85 (mobile), PWA installable, initial JS ≤ 200 KB gzip excluding MapLibre ☐ k6 script: 20 VU briefing p95 < 2.5 s against compose + WireMock.

- [ ] **T-505 · BE · Observability + hardening** — Dep: T-502
  Owns: telemetry setup, logging config, security headers. AC: ☐ metrics for upstream latency, cache hit ratio, rate-limit rejections ☐ CSP, HSTS (non-dev), `X-Content-Type-Options`, `Referrer-Policy` headers (test) ☐ logs never contain coordinates with > 2 dp (test with a log sink).

- [ ] **T-506 · FE · Info pages + disclaimer** — Dep: T-003 · Human gate: H1
  Owns: `frontend/src/features/info/`. AC: ☐ `/data` lists every source with licence and link (from a static list matching §12.2 + OSM/Copernicus) ☐ disclaimer text loaded from i18n keys marked `TODO-H1` until approved.

- [ ] **T-507 · OPS · Deployment** — Dep: T-004, T-505 · Human gate: H6
  Owns: `.github/workflows/deploy.yml`, `docs/deploy.md`. Do: deploy the `make docker` image to the H6 hosting target. Secrets (ORS key) come only from the platform's secret store as env vars. Includes TLS, the domain, and a smoke check of `/health/ready` and `/api/config` after deploy.
  AC: ☐ deploy workflow runs on a manual trigger only ☐ post-deploy smoke check passes ☐ `docs/deploy.md` covers rollback.

### M6 — Beta (human-led; agents assist)

- [ ] **T-601 · ALL · Beta fixes** — Dep: M5 complete · Human gate: H7. Agents pick up issues labelled `beta-bug`, one issue per PR, following §0.2.
- [ ] **T-602 · DATA · Time-model calibration** — Dep: T-106 (with H3 values). Fit `a, b` for §11.2 against the reference times. Update `scoring.json` → `timeModel` and leave `Features:CalibratedTimeModel` for a human to switch on.

### 14.1 Parallelism map

```
T-001 ─┬─ T-002 ─┬─ T-005 ─┬─ T-106            DATA lane
       │         │         ├─ T-202
       │         │         └─ T-402
       │         ├─ T-007                       BE spikes
       │         ├─ T-102 ─┬─ T-203             DOMAIN lane (fully parallel with FE)
       │         │         ├─ T-302
       │         │         └─ T-403
       ├─ T-003 ─┼─ T-006                       FE lane
       │         └─ C-101 ─┬─ C-201 ─┐          CONTRACT lane unblocks FE + BE per slice
       │                   ├─ C-301 ─┼─ C-501
       │                   └─ C-401 ─┘
       └─ (T-002 + T-003) ─ T-004 ── (T-505) ─ T-507   OPS (T-507 gated by H6)
Per slice: C-x01 → { T-x03/x04 BE ‖ T-x04/x05 FE } → QA
```
Maximum useful concurrency: about **5 agents** (OPS/DATA, DOMAIN, BE, FE, QA) plus 1 REVIEW agent.

---

## 15. Global definition of done (every task)

- ☐ `make verify` green locally, with no network
- ☐ Tests added per §5.4 for the code touched
- ☐ No guardrail in §7 broken (the REVIEW agent checks the forbidden-package list, secrets and generated-file edits)
- ☐ Contract changes only in `C-` tasks; `make contract` output committed
- ☐ User-visible strings exist in both `el.json` and `en.json`
- ☐ Task ticked in §14, PR body has the AC checklist, Deviations and Follow-ups
- ☐ Any provisional value is marked `"provisional": true` and its human gate is named in the PR

## 16. REVIEW agent checklist

1. Scope: only files in the task's **Owns** changed.
2. Spec: formulas and thresholds match §11 exactly. Codes match §12.
3. Guardrails §7: no DB packages, no secrets, no frontend upstream calls, no raw species coordinates, no hand-edited generated files.
4. Tests: §5.4 minimums met. No skipped tests without a reason and a linked gate.
5. UX: §9 elements present, tokens from §8 only, a11y rules, i18n complete.
6. Result: approve, or request changes with references to sections of this plan.

## 17. Out of scope for v1 (v2 backlog)

Sightings with storage and moderation (moderators via an external IdP, still no hiker accounts), including the `/report` screen (species chips, count, behaviour, 5 km cell mini-map, photo with client-side EXIF stripping) · place search (`/api/places`: villages, trailheads, refuges) · Redis L2 cache · public developer API with keys · NGO data partnerships · mobile-coverage data · ridge/scramble exposure from curated data · native apps.
