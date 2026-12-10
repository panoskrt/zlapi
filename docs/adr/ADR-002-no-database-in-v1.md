# ADR-002: No database in v1

- **Status:** Accepted
- **Date:** 2026-11-29
- **Decisions:** D-03, D-04, D-05 (PLAN.md §2)

## Context

v1 has no user accounts and no user-generated content: sightings are deferred to v2. The server-side data is reference data that changes rarely: summits, refuges, springs, helipads, roadheads, species, herd zones and scoring tables. Weather and climate data are never stored: forecasts and the seasonal outlook are read live from Open-Meteo (or MET Norway) and only kept in memory for a while. Operating a database would add cost, backups and an attack surface without any v1 feature needing it.

## Decision

- **No database of any kind**: no SQL, NoSQL, Redis, SQLite, LiteDB, or files written at runtime.
- **Server data** is versioned reference files in `/data`. They're validated against JSON Schemas, read-only at runtime, and loaded into memory at startup with STRtree spatial indexes.
- **Caching** is in-process only (HybridCache L1 and output cache).
- **Per-user data** lives only on the device (IndexedDB/localStorage) or in the URL.

## Consequences

- **Benefits:** stateless instances, trivial horizontal scaling, and reproducible behaviour per commit.
- **Data updates:** the data changes through `make data` plus a reviewed PR.
- **Restarts:** the cache is cold after a restart, so upstream budgets (§12.3) must tolerate it.
- **Revisiting:** sightings with moderation (v2) will need a new ADR.
