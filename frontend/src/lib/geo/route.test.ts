import { describe, expect, it } from 'vitest';
import { cellMinZoom, metresPerPixel } from './cells';
import { decodeToLonLat, encodeLonLat, type LonLat } from './polyline';
import { bounds, haversineKm, highestPoint, measureLine, pointAtKm, segmentLines } from './route';

const LINE: LonLat[] = [
  [22.0, 40.0],
  [22.01, 40.0],
  [22.02, 40.0],
];

describe('polyline', () => {
  it('round-trips [lon, lat] at precision 5', () => {
    const enc = encodeLonLat(LINE);
    expect(decodeToLonLat(enc)).toEqual(LINE);
  });
});

describe('route geometry', () => {
  it('rescales distances to the server distance', () => {
    const raw = haversineKm(LINE[0] ?? [0, 0], LINE[2] ?? [0, 0]);
    const line = measureLine(LINE, raw * 2);
    expect(line.km.at(-1)).toBeCloseTo(raw * 2, 6);
  });

  it('interpolates positions along the line and clamps the ends', () => {
    const line = measureLine(LINE, 2);
    expect(pointAtKm(line, 0)).toEqual(LINE[0]);
    expect(pointAtKm(line, 99)).toEqual(LINE[2]);
    const mid = pointAtKm(line, 1);
    expect(mid?.[0]).toBeCloseTo(22.01, 4);
    const quarter = pointAtKm(line, 0.5);
    expect(quarter?.[0]).toBeCloseTo(22.005, 4);
  });

  it('cuts band segments by km', () => {
    const line = measureLine(LINE, 2);
    const segs = segmentLines(line, [
      { fromKm: 0, toKm: 0.5, band: 'lt10' },
      { fromKm: 0.5, toKm: 2, band: 'gt40' },
    ]);
    expect(segs).toHaveLength(2);
    expect(segs[0]?.coordinates).toHaveLength(2);
    expect(segs[1]?.coordinates.length).toBe(3);
    expect(segs[1]?.coordinates.at(-1)).toEqual(LINE[2]);
  });

  it('finds bounds and the highest point', () => {
    expect(bounds(LINE)).toEqual([
      [22.0, 40.0],
      [22.02, 40.0],
    ]);
    const line = measureLine(LINE, 2);
    const top = highestPoint(line, [
      { km: 0, altM: 100 },
      { km: 2, altM: 900 },
      { km: 1, altM: 500 },
    ]);
    expect(top?.altM).toBe(900);
    expect(top?.pos).toEqual(LINE[2]);
  });
});

describe('wildlife cell zoom floor (D-10)', () => {
  it('keeps a 5 km cell at least ~40 px wide', () => {
    for (const lat of [35, 38, 40, 41.8]) {
      const z = cellMinZoom(5, lat);
      const px = 5000 / metresPerPixel(z, lat);
      expect(px).toBeGreaterThanOrEqual(40);
      expect(px).toBeLessThan(44);
    }
  });
});
