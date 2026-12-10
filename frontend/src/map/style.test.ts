import { describe, expect, it } from 'vitest';
import { OSM_TILES, buildStyle } from './style';

describe('buildStyle', () => {
  it('uses the OpenStreetMap raster tiles when no local basemap is served', () => {
    const style = buildStyle('en', false);
    expect(style.sources.osm).toMatchObject({ type: 'raster', tiles: [OSM_TILES], tileSize: 256 });
    expect(OSM_TILES).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    expect(style.layers.map((l) => l.id)).toEqual(['background', 'osm']);
    expect(style.glyphs).toBeUndefined();
  });

  it('uses the local Protomaps archive with local glyphs when it is served', () => {
    const style = buildStyle('el', true);
    expect(style.sources.protomaps).toMatchObject({
      type: 'vector',
      url: 'pmtiles:///tiles/greece.pmtiles',
    });
    expect(style.glyphs).toBe('zlapi-glyphs://tiles/fonts/{fontstack}/{range}.pbf');
  });
});
