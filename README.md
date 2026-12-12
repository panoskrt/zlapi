# zlAPI Web

A React progressive web app and ASP.NET Core backend-for-frontend (BFF) for planning hiking trips in the Greek mountains. It answers one question: *is this outing a good idea, and what should I know before I go?* There are four stages: **Plan** (route analysis), **Decide** (summit go / no-go), **Stay safe** (wildlife and herds) and **Get help** (rescue context). A **Trip Briefing** combines all four for one route on one date.

The guidance is **advisory only**. It does not replace official forecasts or emergency services. In an emergency, call **112**.

The implementation plan, task board and acceptance criteria are in [PLAN.md](./PLAN.md). **How the system is built** (components, request flows, the HTTP API, every third-party service and how it is cached, budgeted and degraded) is described in [docs/architecture.md](./docs/architecture.md). Agent rules are in [CLAUDE.md](./CLAUDE.md).

## Quick start with Docker

You only need Docker; no .NET or Node install is required.

```bash
docker compose up --build
```

Then open http://localhost:8080.

- **Upstreams:** this runs the production image against the live data sources (Open-Meteo, EFFIS, GBIF).
- **Offline mode:** to run without internet, against the recorded upstream responses, use:

  ```bash
  docker compose -f docker-compose.yml -f docker-compose.mock.yml up --build
  ```

- **Make shortcuts:** `make up` runs the live stack, `make up-mock` runs offline mode, and `make logs` / `make down` follow the logs and stop it.
- **Optional settings:** copy `.env.example` to `.env`. It sets:
  - `ZLAPI_PORT`, the host port;
  - the openrouteservice key, which only the two-waypoint mode on `/plan` needs;
  - an OpenTelemetry endpoint;
  - `ATRAPOS_URL`, the link to the [atrapos](https://atrapos-1mgb.onrender.com/) app at the bottom of the Plan panel (set at image build time; empty hides it). For `pnpm dev`/`pnpm build` use `VITE_ATRAPOS_URL`.
- **Health:** `GET /health/ready` reports readiness once the reference data has loaded. The container health check uses it.
- **Basemap:** the map shows OpenStreetMap tiles loaded by the browser from `tile.openstreetmap.org` (online only; nothing is downloaded at build time). If `make tiles` has written `frontend/public/tiles/greece.pmtiles` and it is served (Compose mounts that folder), the app uses that local vector basemap instead, and offline trips also save its map tiles.

## Requirements

- .NET SDK 10 (pinned in `global.json`)
- Node 24 with corepack (pnpm)
- Docker, for `make dev` (WireMock upstreams), `make e2e-real` and `make docker`

## Commands

`make help` lists every target. The main ones:

| Command | What it does |
| --- | --- |
| `make setup` | Restores .NET and pnpm dependencies and installs Playwright Chromium |
| `make dev` | Runs the BFF on http://localhost:5080 against WireMock upstreams, plus the Vite dev server (which proxies `/api` and `/tiles`) |
| `make verify` | The definition-of-done gate: format, build (warnings = errors), backend tests, lint, typecheck, frontend tests, contract drift and data validation. Runs offline. |
| `make contract` | Regenerates `contracts/openapi.json` and `frontend/src/api/schema.d.ts` |
| `make e2e` / `make e2e-real` | Playwright against Vite + MSW, or against the production image + WireMock |
| `make data` | Rebuilds `/data` from OpenStreetMap, Open-Meteo and GBIF. Needs network; never run in CI. Each run stops after 3,000 weighted Open-Meteo calls, leaving most of the 10,000/day free tier to the app; rerun to resume, or pass `--om-budget=N`. |
| `make tiles` | Extracts the Greece basemap to `frontend/public/tiles/greece.pmtiles`. Needs network. |
| `make docker` | Builds the production image (`zlapi:local`) |

## Configuration and secrets

Configuration comes only from `backend/src/Zlapi.Bff/appsettings*.json` and environment variables (ADR-003). The one secret is the openrouteservice key, which is needed only for two-waypoint routing. Set it with:

- `dotnet user-secrets set Upstreams:OpenRouteService:ApiKey <key>` in development;
- the `Upstreams__OpenRouteService__ApiKey` environment variable when deployed.

Never commit it.

## Data and attribution

This is a non-commercial project. It uses the following sources, and attribution is shown wherever their data appears:

- © OpenStreetMap contributors (ODbL)
- Open-Meteo (CC BY 4.0)
- MET Norway (CC BY 4.0), forecast fallback
- openrouteservice
- EFFIS / Copernicus EMS
- GBIF.org
- Protomaps basemap

Protected-species locations are only ever published as ≥5 km grid cells.

The approved "topo field guide" design canvas is private and shared with maintainers separately. Agents use the design tokens and screen specs in PLAN.md §8–§9.
