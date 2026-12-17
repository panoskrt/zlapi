import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import routeOk from '@contracts/examples/analyzeRoute.ok.json';
import { server } from '../../mocks/node';
import { setScenario } from '../../mocks/scenario';
import { DEFAULT_ATRAPOS_URL } from '../../lib/config';
import { todayInAthens } from '../../lib/format';
import { decodeToLonLat } from '../../lib/geo/polyline';
import { useTrip } from '../../state/trip';
import { Map as FakeMap, Marker as FakeMarker } from '../../test/maplibreMock';
import { GPX_TRACK } from '../../test/fixtures/routes';
import { renderRoute } from '../../test/render';
import { SAMPLE_ROUTES } from './samples';

const OLYMPUS = 'Olympus: Refuge A → Mytikas';

function gpxFile(): File {
  return new File([GPX_TRACK], 'prionia.gpx', { type: 'application/gpx+xml' });
}

function captureAnalyze(): { body: () => unknown } {
  let body: unknown = null;
  server.use(
    http.post('*/api/routes/analyze', async ({ request }) => {
      body = await request.json();
      return HttpResponse.json(routeOk);
    }),
  );
  return { body: () => body };
}

async function start() {
  const r = renderRoute('/plan');
  await screen.findByRole('heading', { level: 1, name: 'Where are you heading?' });
  return r;
}

const lastMap = () => FakeMap.instances.at(-1);

describe('/plan', () => {
  it('links to atrapos at the bottom of the panel, in a new tab', async () => {
    await start();
    const panel = screen.getByRole('complementary', { name: 'Route panel' });
    const link = within(panel).getByRole('link', { name: /Atrapos/ });
    expect(link).toHaveAttribute('href', DEFAULT_ATRAPOS_URL);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(panel.lastElementChild).toBe(link);
  });

  it('offers the three ways to bring a route', async () => {
    await start();
    expect(screen.getByRole('button', { name: 'Choose a file' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Draw it on the map/ })).toBeInTheDocument();
    const samples = screen.getByRole('region', { name: 'Or try a classic route' });
    expect(within(samples).getAllByRole('button')).toHaveLength(SAMPLE_ROUTES.length);
    expect(within(samples).getByRole('button', { name: new RegExp(OLYMPUS) })).toBeEnabled();
    expect(
      screen.getByRole('region', { name: 'Map of the route, coloured by steepness' }),
    ).toBeInTheDocument();
  });

  it('analyses a sample route and turns it into the trip', async () => {
    const analyze = captureAnalyze();
    const { user, router } = await start();
    await user.click(screen.getByRole('button', { name: new RegExp(OLYMPUS) }));

    expect(await screen.findByRole('heading', { level: 1, name: OLYMPUS })).toBeInTheDocument();
    expect(analyze.body()).toEqual({ polyline: SAMPLE_ROUTES[0]?.polyline });
    expect(screen.getByText('4,123 points → 312 after simplification')).toBeInTheDocument();
    expect(screen.getByText('10.6')).toBeInTheDocument();
    expect(screen.getByText('1,866')).toBeInTheDocument();
    expect(
      screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === '5 h 15 – 5 h 45'),
    ).toBeInTheDocument();
    expect(screen.getByText('T4 · Alpine hike')).toBeInTheDocument();
    expect(screen.getByText('very steep (≥ 40 %)', { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /< 10 %: 14%/ })).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Build trip briefing' })).toHaveAttribute(
      'href',
      '/briefing',
    );
    expect(screen.getByRole('link', { name: 'Check summit weather' })).toHaveAttribute(
      'href',
      `/summits/olympus-mytikas?date=${todayInAthens()}`,
    );
    // Attribution: in the panel's sources line and on the map.
    const osm = screen.getAllByRole('link', { name: '© OpenStreetMap contributors' });
    expect(osm.length).toBeGreaterThanOrEqual(2);
    for (const a of osm)
      expect(a).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
    expect(screen.getByText(/data updated/)).toHaveTextContent('provisional values');

    // The trip is stored and the shareable fragment carries the server-simplified polyline.
    expect(useTrip.getState()).toMatchObject({
      polyline: routeOk.polyline,
      name: OLYMPUS,
      summitId: 'olympus-mytikas',
    });
    await waitFor(() =>
      expect(router.state.location.hash).toContain(`r=${encodeURIComponent(routeOk.polyline)}`),
    );
    expect(router.state.location.hash).toContain('s=olympus-mytikas');

    // Drawn on the map, coloured by steepness band, and framed.
    await waitFor(() => {
      const src = lastMap()?.getSource('route')?.data as { features: unknown[] } | undefined;
      expect(src?.features.length).toBeGreaterThan(0);
    });
    await waitFor(() => expect(lastMap()?.calls.some((c) => c.method === 'fitBounds')).toBe(true));
  });

  it('uploads a file and posts the full-resolution track', async () => {
    const analyze = captureAnalyze();
    const { user } = await start();
    await user.upload(screen.getByLabelText('Choose a file'), gpxFile());
    expect(await screen.findByRole('heading', { level: 1, name: 'prionia' })).toBeInTheDocument();
    const posted = analyze.body() as { polyline: string };
    expect(decodeToLonLat(posted.polyline)).toHaveLength(4);
  });

  it('shows a parse error for a file without a track', async () => {
    const { user } = await start();
    await user.upload(
      screen.getByLabelText('Choose a file'),
      new File(['<gpx></gpx>'], 'empty.gpx', { type: 'application/gpx+xml' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No track or route line was found in the file.',
    );
    // Still on the start screen, ready for another file.
    expect(screen.getByRole('button', { name: 'Choose a file' })).toBeInTheDocument();
  });

  it('shows the server error for a route outside Greece', async () => {
    setScenario('out_of_area');
    const { user } = await start();
    await user.click(screen.getByRole('button', { name: new RegExp(OLYMPUS) }));
    expect(await screen.findByRole('alert')).toHaveTextContent('outside Greece');
  });

  it('marks the inputs busy while the route is analysed', async () => {
    server.use(http.post('*/api/routes/analyze', () => new Promise<never>(() => undefined)));
    const { user } = await start();
    await user.click(screen.getByRole('button', { name: new RegExp(OLYMPUS) }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Choose a file' })).toHaveAttribute(
        'aria-busy',
        'true',
      ),
    );
    expect(screen.getByRole('button', { name: new RegExp(OLYMPUS) })).toBeDisabled();
  });

  it('draws a route from two points picked on the map', async () => {
    const analyze = captureAnalyze();
    const { user } = await start();
    await user.click(screen.getByRole('button', { name: /Draw it on the map/ }));
    expect(screen.getByRole('heading', { name: 'Pick start and finish' })).toBeInTheDocument();
    expect(screen.getByText('Tap the start point')).toBeInTheDocument();
    const find = screen.getByRole('button', { name: 'Find route' });
    expect(find).toBeDisabled();

    await waitFor(() => expect(lastMap()?.handlers.get('click')?.length).toBeGreaterThan(0));
    lastMap()?.click(22.42, 40.08);
    expect(await screen.findByText('Now tap the finish')).toBeInTheDocument();
    // The second tap finds the route straight away.
    lastMap()?.click(22.3586, 40.0857);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Route between two points' }),
    ).toBeInTheDocument();
    expect(analyze.body()).toEqual({
      from: { lat: 40.08, lon: 22.42 },
      to: { lat: 40.0857, lon: 22.3586 },
    });
  });

  it('says exactly why no route was found between two points, and retries', async () => {
    server.use(
      http.post('*/api/routes/analyze', () =>
        HttpResponse.json(
          {
            title: 'No route found',
            status: 422,
            code: 'route.no_route',
            detail: 'The end point is more than 1,000 m from any path openrouteservice knows.',
          },
          { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    const { user } = await start();
    await user.click(screen.getByRole('button', { name: /Draw it on the map/ }));
    await waitFor(() => expect(lastMap()?.handlers.get('click')?.length).toBeGreaterThan(0));
    lastMap()?.click(22.42, 40.08);
    await screen.findByText('Now tap the finish');
    lastMap()?.click(22.3586, 40.0857);
    expect(
      await screen.findByText('No hiking route was found between these points.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Details: The end point is more than 1,000 m from any path openrouteservice knows.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('route.no_route · HTTP 422')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('cancels drawing', async () => {
    const { user } = await start();
    await user.click(screen.getByRole('button', { name: /Draw it on the map/ }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(
      screen.getByRole('heading', { level: 1, name: 'Where are you heading?' }),
    ).toBeInTheDocument();
  });

  it('restores the analysis from a shared link', async () => {
    renderRoute(`/plan#r=${encodeURIComponent(routeOk.polyline)}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Untitled route' }),
    ).toBeInTheDocument();
    expect(screen.getByText('T4 · Alpine hike')).toBeInTheDocument();
  });

  it('marks a profile from MET Norway as rough, with the reason first', async () => {
    server.use(
      http.post('*/api/routes/analyze', () =>
        HttpResponse.json({
          ...routeOk,
          meta: { ...routeOk.meta, warnings: ['elevation.reduced_detail'] },
        }),
      ),
    );
    renderRoute(`/plan#r=${encodeURIComponent(routeOk.polyline)}`);
    const warnings = await screen.findByRole('list', { name: 'Warnings' });
    expect(warnings).toHaveTextContent(/heights come from MET Norway \(yr\)/);
    expect(screen.getAllByRole('list', { name: 'Warnings' })).toHaveLength(1);
    expect(screen.getByText('≈ 1,866')).toBeInTheDocument();
    expect(screen.getByText(/≈.*T\d/)).toBeInTheDocument();
  });

  it('shows a loading state while a shared route is restored', async () => {
    server.use(http.post('*/api/routes/analyze', () => new Promise<never>(() => undefined)));
    renderRoute(`/plan#r=${encodeURIComponent(routeOk.polyline)}`);
    expect(await screen.findByRole('status', { name: 'Analysing the route…' })).toBeInTheDocument();
  });

  it('shows an error with retry when a shared route cannot be restored', async () => {
    setScenario('error');
    const { user } = renderRoute(`/plan#r=${encodeURIComponent(routeOk.polyline)}`);
    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
    setScenario('default');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Untitled route' }),
    ).toBeInTheDocument();
  });

  it('moving along the profile moves the map marker', async () => {
    renderRoute(`/plan#r=${encodeURIComponent(routeOk.polyline)}`);
    await screen.findByRole('heading', { level: 1, name: 'Untitled route' });
    const [slider] = screen.getAllByRole('slider', { name: 'Position on route' });
    if (!slider) throw new Error('slider');
    await waitFor(() => expect(lastMap()?.getSource('route')).toBeDefined());
    fireEvent.change(slider, { target: { value: '5' } });
    await waitFor(() => expect(FakeMarker.instances.at(-1)?.lngLat).not.toBeNull());
    const first = FakeMarker.instances.at(-1)?.lngLat;
    fireEvent.change(slider, { target: { value: '10' } });
    await waitFor(() => expect(FakeMarker.instances.at(-1)?.lngLat).not.toEqual(first));
  });

  it('"New route" clears the trip', async () => {
    // A complete fragment, as the hash sync itself writes it, so no later fragment update re-applies it.
    const full = `#r=${encodeURIComponent(routeOk.polyline)}&d=${todayInAthens()}&t=07%3A00`;
    const { user } = renderRoute(`/plan${full}`);
    await screen.findByRole('heading', { level: 1, name: 'Untitled route' });
    await user.click(screen.getByRole('button', { name: 'New route' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Where are you heading?' }),
    ).toBeInTheDocument();
    expect(useTrip.getState()).toMatchObject({ polyline: null, name: null, summitId: null });
  });
});
