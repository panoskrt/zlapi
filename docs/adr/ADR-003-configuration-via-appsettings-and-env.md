# ADR-003: Configuration via appsettings and environment variables

- **Status:** Accepted
- **Date:** 2026-11-29
- **Decisions:** D-06 (PLAN.md §2), §12.1

## Context

The BFF needs these settings:

- upstream base URLs, timeouts and budgets;
- cache durations and rate limits;
- domain parameters;
- feature flags;
- one secret: the OpenRouteService API key.

Agents and humans must be able to see every setting, and no secret may ever be committed.

## Decision

- **Where configuration lives:** only in `appsettings.json`, `appsettings.{Environment}.json` and environment variables. Environment variables use `__` as the section separator and override the files.
- **Secrets:** supplied only as environment variables in deployed environments, and through `dotnet user-secrets` in development. Committed files keep `"ApiKey": ""`.
- **Options classes:** each config section binds to one class under `Zlapi.Bff/Options` with `BindConfiguration`, `ValidateDataAnnotations()` and `ValidateOnStart()`. Invalid configuration fails at startup.
- **What clients see:** `/api/config` exposes only `Features`, `Client`, and `Domain.ForecastHorizonDays`/`StaleAfterHours`.

## Consequences

- There's no configuration server or key vault SDK dependency in v1.
- CI greps the built image and repo for non-empty `ApiKey` values.
- Development points every upstream at WireMock through `appsettings.Development.json`.
