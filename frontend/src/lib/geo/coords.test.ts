import { describe, expect, it } from 'vitest';
import { compassPoint, coordinateFormats, formatDms, groupDigits, toEgsa87, toUtm } from './coords';

// Golden values computed with proj4js 2.23 (PROJ-compatible transverse Mercator), EPSG:2100 with
// TOWGS84 -199.87,74.79,246.62,0,0,0,0 and WGS84 UTM 34N/35N. Tolerance 1 m (rounding to metres).
const GOLDEN: {
  lat: number;
  lon: number;
  egsa: [number, number];
  utm: [string, number, number];
}[] = [
  { lat: 40.08391, lon: 22.3627, egsa: [360258, 4438068], utm: ['34N', 616179, 4437960] },
  { lat: 40.08571, lon: 22.35861, egsa: [359913, 4438275], utm: ['34N', 615827, 4438155] },
  { lat: 37.97, lon: 23.72, egsa: [475257, 4202236], utm: ['34N', 738928, 4205977] },
  { lat: 35.3, lon: 25.1, egsa: [599862, 3906578], utm: ['35N', 327246, 3907968] },
  { lat: 39.0, lon: 21.0, egsa: [240049, 4320772], utm: ['34N', 500000, 4316777] },
];

describe('coordinate formats (PLAN §11.8, computed on the client for offline /help)', () => {
  it.each(GOLDEN)('EGSA87 and UTM for $lat, $lon', ({ lat, lon, egsa, utm }) => {
    const g = toEgsa87(lat, lon);
    expect(Math.abs(g.x - egsa[0])).toBeLessThanOrEqual(1);
    expect(Math.abs(g.y - egsa[1])).toBeLessThanOrEqual(1);
    const u = toUtm(lat, lon);
    expect(u.zone).toBe(utm[0]);
    expect(Math.abs(u.e - utm[1])).toBeLessThanOrEqual(1);
    expect(Math.abs(u.n - utm[2])).toBeLessThanOrEqual(1);
  });

  it('formats decimal with 5 dp and DMS to the nearest second', () => {
    const f = coordinateFormats(40.08391, 22.3627);
    expect(f.decimal).toBe('40.08391, 22.36270');
    expect(f.dms).toBe('40°05′02″N 22°21′46″E');
    expect(f.egsa87.text).toBe('X 360 258 · Y 4 438 068');
    expect(f.utm.text).toBe('34N 616 179 E 4 437 960 N');
  });

  it('carries 59.5″ up to the next minute', () => {
    // 0.0165277…° = 59.5″
    expect(formatDms(10 + 59.5 / 3600, 20)).toBe('10°01′00″N 20°00′00″E');
    expect(formatDms(-(10 + 59.6 / 3600), -20.5)).toBe('10°01′00″S 20°30′00″W');
  });

  it('groups digits with spaces', () => {
    expect(groupDigits(4437520)).toBe('4 437 520');
    expect(groupDigits(384870.4)).toBe('384 870');
    expect(groupDigits(999)).toBe('999');
  });

  it('maps bearings to compass points', () => {
    expect(compassPoint(0)).toBe('N');
    expect(compassPoint(112)).toBe('E');
    expect(compassPoint(135)).toBe('SE');
    expect(compassPoint(359)).toBe('N');
    expect(compassPoint(-90)).toBe('W');
  });
});
