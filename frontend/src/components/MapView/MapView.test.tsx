import { createRef } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { Map as FakeMap, Marker as FakeMarker, resetMapMock } from '../../test/maplibreMock';
import { tokens } from '../../../tailwind.config';
import { MapView } from './MapView';
import { setWebGLOverride } from './webgl';
import type { MapApi } from './types';

async function renderMap() {
  const ref = createRef<MapApi>();
  render(
    <MapView
      ref={ref}
      styleUrl="/tiles/style.json"
      label="Test map"
      pills={[{ group: 'route', label: 'Route' }]}
    />,
  );
  await act(async () => {
    await Promise.resolve();
  });
  const map = FakeMap.instances.at(-1);
  if (!map || !ref.current) throw new Error('map not created');
  return { api: ref.current, map };
}

afterEach(() => resetMapMock());

describe('MapView', () => {
  it('always shows the OpenStreetMap attribution and uses the configured style', async () => {
    const { map } = await renderMap();
    expect(screen.getByTestId('map-attribution')).toHaveTextContent('© OpenStreetMap contributors');
    expect(map.options.style).toBe('/tiles/style.json');
    expect(screen.getByRole('region', { name: 'Test map' })).toBeInTheDocument();
  });

  it('addRoute draws segments coloured by steepness band', async () => {
    const { api, map } = await renderMap();
    act(() =>
      api.addRoute([
        {
          band: 'lt10',
          coordinates: [
            [22, 40],
            [22.1, 40],
          ],
        },
        {
          band: 'gt40',
          coordinates: [
            [22.1, 40],
            [22.2, 40],
          ],
        },
      ]),
    );
    const data = map.getSource('route')?.data as { features: { properties: { band: string } }[] };
    expect(data.features.map((f) => f.properties.band)).toEqual(['lt10', 'gt40']);
    const paint = map.getLayer('route-line')?.paint as Record<string, unknown>;
    const expr = JSON.stringify(paint['line-color']);
    expect(expr).toContain(tokens['steep-1-line']);
    expect(expr).toContain(tokens['steep-4']);
  });

  it('addPoints and addCells create layers; cells cap the zoom-out (≥ ~40 px per 5 km cell)', async () => {
    const { api, map } = await renderMap();
    act(() => api.addPoints('refuge', [{ id: 'a', position: [22, 40] }]));
    expect(map.getLayer('points-refuge')).toBeDefined();
    act(() =>
      api.addCells(
        [
          {
            id: 'c',
            group: 'wildlife',
            risk: 'high',
            rings: [
              [
                [22.3, 40.06],
                [22.37, 40.06],
                [22.37, 40.1],
                [22.3, 40.1],
                [22.3, 40.06],
              ],
            ],
          },
        ],
        { sizeKm: 5 },
      ),
    );
    const layer = map.getLayer('cells-wildlife-fill');
    expect(layer?.minzoom).toBeGreaterThan(8.5);
    expect(map.minZoom).toBe(layer?.minzoom);
  });

  it('setMarker places and removes the hover marker; fitBounds is forwarded', async () => {
    const { api, map } = await renderMap();
    act(() => api.setMarker([22.3, 40.1]));
    expect(FakeMarker.instances[0]?.lngLat).toEqual([22.3, 40.1]);
    act(() => api.setMarker(null));
    expect(FakeMarker.instances[0]?.removed).toBe(true);
    act(() =>
      api.fitBounds([
        [22, 40],
        [23, 41],
      ]),
    );
    expect(map.calls.some((c) => c.method === 'fitBounds')).toBe(true);
  });

  it('zoom, 3D and layer pill controls are real buttons', async () => {
    const user = userEvent.setup();
    const { api, map } = await renderMap();
    act(() =>
      api.addRoute([
        {
          band: 'lt10',
          coordinates: [
            [22, 40],
            [22.1, 40],
          ],
        },
      ]),
    );
    await user.click(screen.getByRole('button', { name: 'Zoom in' }));
    await user.click(screen.getByRole('button', { name: 'Toggle 3D view' }));
    expect(map.calls.map((c) => c.method)).toEqual(expect.arrayContaining(['zoomIn', 'easeTo']));
    await user.click(screen.getByRole('button', { name: 'Route' }));
    expect(map.layout.get('route-line')).toBe('none');
    expect(screen.getByRole('button', { name: 'Route' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows a text fallback without WebGL', () => {
    setWebGLOverride(false);
    render(<MapView styleUrl="/tiles/style.json" label="Test map" />);
    expect(screen.getByText(/needs WebGL/)).toBeInTheDocument();
    expect(screen.getByTestId('map-attribution')).toBeInTheDocument();
  });
});
