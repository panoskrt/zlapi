# ADR-001: Same-origin .NET BFF

- **Status:** Accepted
- **Date:** 2026-11-29
- **Decisions:** D-02, D-07, D-08, D-09 (PLAN.md §2)

## Context

The app combines data from several third-party services: Open-Meteo, OpenRouteService, EFFIS and GBIF. They have shared free-tier quotas. One of them needs an API key. Several need safety-relevant post-processing: scoring, grading, and generalising species locations. If the browser called them directly, the key would be exposed, quotas would be spent per user with no shared cache, and the safety maths would live in an untested client.

## Decision

An **ASP.NET Core (.NET 10) Minimal API backend-for-frontend** serves everything from one origin:

- `/` serves the React build, with an SPA fallback;
- `/tiles/*` serves the PMTiles basemap (static files with HTTP range requests);
- `/api/*` serves the UI-shaped endpoints.

The browser never calls third-party data APIs. The OpenAPI contract is generated from the BFF at build time, and the frontend client is generated from that contract.

## Consequences

- **Benefits:**
  - No CORS in production.
  - One cache protects the upstream quotas.
  - The ORS key stays server-side.
  - D-10 generalisation is enforced in one place.
  - A briefing is one round trip.
- **Costs:**
  - The BFF is a single deployable that must be kept available.
  - Upstream failures must be degraded explicitly on the server.
- **Limits:** the BFF holds no state, renders no HTML, and exposes no public developer API in v1.
