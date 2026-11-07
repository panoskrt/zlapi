# ADR-001: Same-origin .NET BFF

- Status: Accepted
- Date: 2026-11-07

## Context

The application combines browser-based trip planning with data from upstream
weather, routing, fire, and wildlife services. The browser must not expose
upstream credentials or call those services directly.

## Decision

Use an ASP.NET Core backend-for-frontend to serve the React application, map
tiles, and `/api/*` from the same origin. The BFF owns upstream calls, caching,
response composition, and safety-related domain calculations. Production does
not use CORS.

## Consequences

- The browser uses only same-origin application endpoints.
- Upstream credentials and quotas are managed by the BFF.
- The BFF does not become a general-purpose public developer API.
- Static assets and API deployment share one origin.
