# ADR-002: No database in v1

- Status: Accepted
- Date: 2026-11-07

## Context

The first release is advisory, has no user accounts, and must remain simple to
operate without persistent user state on the server.

## Decision

Do not use a database, ORM, cache server, or runtime file writes in v1.
Persistent server reference data consists of versioned files under `/data`,
loaded into memory and treated as read-only at runtime. Per-user data remains
on the user's device or in the URL.

## Consequences

- Server data changes are delivered as versioned deployments.
- Application instances do not need shared mutable storage.
- Features that require server-side user state are out of scope for v1.
