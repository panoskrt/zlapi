# ADR-003: Configuration through appsettings and environment variables

- Status: Accepted
- Date: 2026-11-07

## Context

The BFF needs environment-specific upstream endpoints and operational settings,
while secrets must not be committed to the repository.

## Decision

Use `appsettings*.json` and environment variables for configuration. Environment
variables override JSON using the standard `__` section separator. Keep API
keys empty in committed settings; supply secrets only through environment
variables or .NET user-secrets during development.

## Consequences

- Deployments can configure the BFF without modifying source files.
- Committed configuration contains no secret values.
- Options should be validated during application startup.
