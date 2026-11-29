See [PLAN.md](./PLAN.md) for product context, architecture, and task details.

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

## 6. Commands (`Makefile`, the only interface agents should use)

| Command | What it does | Network |
| --- | --- | --- |
| `make setup` | `corepack enable`, `pnpm install`, `dotnet restore`, `dotnet tool restore`, Playwright browsers | yes |
| `make dev` | BFF (`dotnet watch`, Development env, WireMock upstreams) + Vite dev server (proxy `/api`, `/tiles`) | no |
| `make verify` | **Definition-of-done gate:** `dotnet format --verify-no-changes`, `dotnet build` (warnings = errors), `dotnet test`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, contract drift check, data schema validation | no |
| `make contract` | Build BFF → regenerate `contracts/openapi.json` → regenerate `frontend/src/api/schema.d.ts` | no |
| `make e2e` | Playwright against Vite + MSW | no |
| `make e2e-real` | `docker compose up` (bff + wiremock) → Playwright against the real BFF | no |
| `make data` | Run `Zlapi.DataGen` to rebuild `/data` (Overpass, GBIF, Open-Meteo archive) | **yes**, never in CI |
| `make tiles` | Download a pinned Protomaps build, extract the Greece bbox to `frontend/public/tiles/greece.pmtiles` with a pinned `pmtiles` CLI (checksum verified) | **yes** |
| `make docker` | Build the production image | yes |

`make verify` must pass **offline**. Tests never call real upstreams.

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
