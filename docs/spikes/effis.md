# Spike: EFFIS fire danger for a point and date (T-007)

Date: 2026-11-29

## Question

Is there a documented, reliable way to get the EFFIS fire danger class (and the FWI value, if possible) for one point and one date?

## What was tried

1. **EFFIS WMS** (`https://maps.effis.emergency.copernicus.eu/effis`).
   - `GetCapabilities` lists the fire danger forecast layers `mf010.fwi`, `.ffmc`, `.dmc`, `.dc`, `.isi`, `.bui`, `.anomaly` and `.ranking`. They have a daily `time` dimension (2018-01-01/2099-12-31).
   - Only `mf010.query` is queryable.
2. **`GetFeatureInfo` on `mf010.query`**, WMS 1.3.0, `CRS=EPSG:4326`, a small bbox around Mytikas, `STYLES=` (required by MapServer 8), `TIME=YYYY-MM-DD`. The request:

   ```
   GET /effis?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo&LAYERS=mf010.query&QUERY_LAYERS=mf010.query
       &STYLES=&CRS=EPSG:4326&BBOX=40.07,22.34,40.10,22.37&WIDTH=3&HEIGHT=3&I=1&J=1
       &INFO_FORMAT=application/vnd.ogc.gml&TIME=2026-07-15
   ```

   - **Result:** a feature is returned, but it has **no attributes** (no FWI value, no class). This was the same for `text/plain` and GML, and for winter dates (2026-11-29/30) and summer dates (2026-07-15, 2025-08-01).
   - The recorded response is `backend/tests/wiremock/__files/effis-getfeatureinfo-empty.gml`.
3. **Other routes, not usable in v1:**
   - The Copernicus CEMS Early Warning Data Store needs an account and API key, and returns NetCDF grids. That's a new credential plus a raster pipeline.
   - Scraping the EFFIS viewer would be brittle and isn't a documented interface.

## Recommendation

**Ship v1 with the documented fallback.**

- `GET /api/fire/danger` returns `level: "unavailable"`, `fwi: null`, plus `meta.warnings: ["fire.unavailable"]`, and `meta.sources` links to the EFFIS viewer.
- In the summit window the `fire` factor becomes `unknown` with penalty 0 and a `factor.unknown.fire` warning (§11.5). The briefing's `fire` section is `degraded`.

The integration still exists so that real data can be switched on without code changes:

- `EffisClient` calls the `GetFeatureInfo` request above and parses a numeric `fwi` (or `value`) attribute if one ever appears.
- It maps FWI to the EFFIS classes. These are provisional, so verify them before relying on them:
  - very low < 5.2
  - low < 11.2
  - moderate < 21.3
  - high < 38.0
  - very high < 50.0
  - extreme ≥ 50.0
- With no attribute, it returns `unavailable`.
- Setting `Upstreams:Effis:BaseUrl` to an empty string turns the call off completely.

**Follow-up (human):** ask the EFFIS/JRC team for a supported point query (GWIS API), or approve a CEMS data-store integration as a v2 item.
