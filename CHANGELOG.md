# Changelog

## 2026-12-10

### Changed

- The map now shows OpenStreetMap tiles, loaded by your browser from `tile.openstreetmap.org`, whenever the local basemap is not installed. This is the case on the hosted app, where the map used to be a blank background with a "Basemap not installed (make tiles)" notice. Nothing is downloaded at build time. If `make tiles` has written `greece.pmtiles` and the app serves it, the app keeps using that local vector basemap.
- With the OpenStreetMap map, *Save offline* saves the briefing, rescue details and route without map tiles. The button no longer shows a map size, and the confirmation says the online map cannot be stored for offline use (the OpenStreetMap tile policy does not allow downloading tiles in bulk).
- The map credits read "© OpenStreetMap contributors" with the OpenStreetMap map and add "· Protomaps" only with the local basemap.
- The Content Security Policy allows images and requests from `https://tile.openstreetmap.org`. The `Referrer-Policy` is now `strict-origin-when-cross-origin` instead of `no-referrer`, because the OpenStreetMap tile servers refuse browser requests without a Referer. Other sites receive only the app's origin, never the page path or the route in the address.
