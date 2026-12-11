import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import routeOk from '@contracts/examples/analyzeRoute.ok.json';
import wildlifeOk from '@contracts/examples/getWildlifeSpecies.ok.json';
import { server } from '../../mocks/node';
import { setScenario } from '../../mocks/scenario';
import { monthOf } from '../../lib/format';
import { cellMinZoom } from '../../lib/geo/cells';
import { useTrip } from '../../state/trip';
import { mockGeolocation } from '../../test/geolocation';
import { Map as FakeMap } from '../../test/maplibreMock';
import { el } from '../../test/dom';
import { renderRoute } from '../../test/render';

const LINK = '/safety?lat=40.08391&lon=22.3627&alt=2650';

/** Records the query strings of the wildlife and herd requests. */
function recordRequests(): URL[] {
  const urls: URL[] = [];
  server.events.on('request:start', ({ request }) => {
    if (/\/api\/(wildlife|safety)\//.test(request.url)) urls.push(new URL(request.url));
  });
  return urls;
}

afterEach(() => server.events.removeAllListeners());

const lastMap = () => FakeMap.instances.at(-1);

describe('/safety', () => {
  it('asks for a place when there is none', async () => {
    renderRoute('/safety');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Herds and wildlife' }),
    ).toBeInTheDocument();
    expect(screen.getByText('No place chosen yet')).toBeInTheDocument();
    expect(screen.getByText('Choose a place')).toBeInTheDocument();
    expect(screen.queryByText('Flocks and sheepdogs')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Map; tap to choose a place' })).toBeInTheDocument();
  });

  it('shows herds and wildlife for the generalized cell of a linked place', async () => {
    const urls = recordRequests();
    renderRoute(LINK);
    expect(await screen.findByText('The summit you were looking at')).toBeInTheDocument();
    expect(await screen.findByText('Cell E76N887 · 5 km')).toBeInTheDocument();

    expect(await screen.findByText('Moderate risk')).toBeInTheDocument();
    expect(
      screen.getByText('Known summer pasture, grazed May–October (confidence: low).'),
    ).toBeInTheDocument();

    const species = screen.getByRole('region', { name: 'Wildlife you may meet' });
    const cards = within(species).getAllByRole('article');
    expect(cards).toHaveLength(2);
    expect(within(el(cards[0])).getByRole('heading', { name: 'Brown bear' })).toBeInTheDocument();
    expect(within(species).getByText('High if close')).toBeInTheDocument();
    expect(within(species).getAllByRole('img', { name: 'Presence: Possible' })).toHaveLength(2);
    expect(
      within(species).getByText('2 GBIF records within about 7 km since 2000'),
    ).toBeInTheDocument();

    expect(
      screen.getByText(/shown for 5 km grid cells, never exact locations/),
    ).toBeInTheDocument();
    expect(screen.getByText(/data updated/)).toBeInTheDocument();

    const wildlife = urls.find((u) => u.pathname.endsWith('/wildlife/species'));
    expect(wildlife?.searchParams.get('lat')).toBe('40.0839');
    expect(wildlife?.searchParams.get('lon')).toBe('22.3627');
    expect(wildlife?.searchParams.get('alt')).toBe('2650');
    expect(wildlife?.searchParams.get('month')).toBe(String(monthOf(useTrip.getState().date)));
  });

  it('says presence is unknown when GBIF is unavailable, not that no species live here', async () => {
    server.use(
      http.get('*/api/wildlife/species', () =>
        HttpResponse.json({
          ...wildlifeOk,
          species: [],
          meta: { ...wildlifeOk.meta, warnings: ['gbif.unavailable'] },
        }),
      ),
    );
    renderRoute(LINK);
    expect(
      await screen.findByText(
        'Wildlife records could not be loaded from GBIF, so presence is unknown. Stay alert as usual.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/GBIF has no records/)).not.toBeInTheDocument();
  });

  it('draws the cell and never lets it shrink below ~40 px (D-10)', async () => {
    renderRoute(LINK);
    await screen.findByText('Cell E76N887 · 5 km');
    await waitFor(() => {
      const cells = lastMap()?.getSource('cells')?.data as { features: unknown[] } | undefined;
      expect(cells?.features).toHaveLength(1);
    });
    const floor = cellMinZoom(5, 40.08391);
    expect(floor).toBeGreaterThan(4);
    await waitFor(() => expect(lastMap()?.minZoom).toBeCloseTo(floor, 5));
    // Only the chosen place is drawn as a point: no species observation locations.
    const points = lastMap()?.getSource('points')?.data as {
      features: { properties: { kind: string } }[];
    };
    expect(points.features.map((f) => f.properties.kind)).toEqual(['pick']);
    expect(lastMap()?.calls.some((c) => c.method === 'fitBounds')).toBe(true);
  });

  it('uses the high point of the planned trip', async () => {
    useTrip.getState().setRoute(routeOk.polyline, 'Mytikas day');
    renderRoute('/safety');
    expect(await screen.findByText('Highest point of “Mytikas day”')).toBeInTheDocument();
    expect(await screen.findByText('Cell E76N887 · 5 km')).toBeInTheDocument();
  });

  it('a tap on the map chooses the place', async () => {
    const urls = recordRequests();
    renderRoute(LINK);
    await screen.findByText('Cell E76N887 · 5 km');
    lastMap()?.click(21.7, 39.9);
    expect(await screen.findByText('The point you tapped on the map')).toBeInTheDocument();
    await waitFor(() => expect(urls.some((u) => u.searchParams.get('lon') === '21.7')).toBe(true));
  });

  it('uses the device location on request', async () => {
    mockGeolocation({ lat: 40.1, lon: 22.4, alt: 2000 });
    const { user } = renderRoute('/safety');
    await user.click(await screen.findByRole('button', { name: 'Use my location' }));
    expect(await screen.findByText('Your current location')).toBeInTheDocument();
    expect(await screen.findByText('Cell E76N887 · 5 km')).toBeInTheDocument();
  });

  it('explains a denied location permission', async () => {
    mockGeolocation(null);
    const { user } = renderRoute('/safety');
    await user.click(await screen.findByRole('button', { name: 'Use my location' }));
    expect(await screen.findByText('Location permission was denied.')).toBeInTheDocument();
  });

  it('re-queries for another month', async () => {
    const urls = recordRequests();
    const { user } = renderRoute(LINK);
    await screen.findByText('Cell E76N887 · 5 km');
    await user.selectOptions(screen.getByLabelText('Month'), 'January');
    await waitFor(() => expect(urls.some((u) => u.searchParams.get('month') === '1')).toBe(true));
  });

  it('shows loading states', async () => {
    server.use(
      http.get('*/api/wildlife/species', () => new Promise<never>(() => undefined)),
      http.get('*/api/safety/animals', () => new Promise<never>(() => undefined)),
    );
    renderRoute(LINK);
    expect(await screen.findAllByRole('status', { name: 'Loading…' })).toHaveLength(2);
  });

  it('shows error states for each section', async () => {
    setScenario('error');
    renderRoute(LINK);
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
    for (const a of screen.getAllByRole('alert'))
      expect(a).toHaveTextContent('temporarily unavailable');
  });
});
