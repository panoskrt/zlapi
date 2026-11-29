/** MapLibre uses 512 px tiles; ground resolution at zoom z and latitude φ. */
export function metresPerPixel(zoom: number, lat: number): number {
  return (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);
}

/**
 * The lowest zoom at which a generalized cell of `sizeKm` is at least `minPx` pixels wide.
 * The wildlife layer uses this as its zoom floor so a 5 km cell is never drawn smaller than ~40 px
 * (it never looks like a precise point, D-10).
 */
export function cellMinZoom(sizeKm: number, lat: number, minPx = 40): number {
  const targetMpp = (sizeKm * 1000) / minPx;
  const z = Math.log2((40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * targetMpp));
  return Math.max(0, Math.ceil(z * 10) / 10);
}
