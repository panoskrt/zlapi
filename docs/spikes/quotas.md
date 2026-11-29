# Spike: upstream free-tier limits (T-007, §12.3)

Retrieved: 2026-11-29

| Upstream | Free-tier limits | Source | Status | `DailyBudget` default |
| --- | --- | --- | --- | --- |
| Open-Meteo (forecast + elevation) | 600 calls/min, 5,000/hour, **10,000/day**, 300,000/month; non-commercial only | https://open-meteo.com/en/terms | confirmed | **8000** (80 % of the daily limit; 30 days × 8,000 = 240,000, below the monthly limit) |
| openrouteservice (directions, foot-hiking) | Standard plan ≈ 2,000 directions/day, 40/min | https://account.heigit.org/info/plans | **not confirmed** (the page is rendered by JavaScript) | **1500**; check the plan for the key you use |
| GBIF occurrence search | No published hard quota (fair use) | https://techdocs.gbif.org/en/openapi/ | n/a | 0 (unlimited); responses are cached 7 days per cell + taxon |
| EFFIS WMS | No published quota | https://forest-fire.emergency.copernicus.eu/ | n/a | 0; returns no values today (see `effis.md`) |

## Cost per request

- **Route analysis:** up to 20 elevation calls (2,000 samples ÷ 100), plus 1 ORS call in waypoint mode. It's cached for 24 h by `routeKey`.
- **Summit window:** 1 forecast call, cached for 60 min per summit and date. A last-good copy is kept for 24 h and served as `stale` when the upstream fails.
- **Briefing:** a route analysis, plus 1 forecast call (summit/highest point), plus 1 EFFIS call, plus up to 3 × species GBIF counts. The GBIF counts are cached.
- **Rescue context:** 0 calls when the client sends `alt`. Otherwise 1 elevation call, cached by coordinates rounded to 4 dp.

With 8,000 Open-Meteo calls a day, that's about 400 uncached route analyses a day in the worst case. When the budget runs out, requests fail fast with `503 upstream.quota_exhausted`, or the affected briefing section is degraded.
