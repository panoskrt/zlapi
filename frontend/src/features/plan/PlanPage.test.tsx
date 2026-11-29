import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import routeOk from '@contracts/examples/analyzeRoute.ok.json';
import { server } from '../../mocks/node';
import { setScenario } from '../../mocks/scenario';
import { Marker as FakeMarker, Map as FakeMap, resetMapMock } from '../../test/maplibreMock';
import { FakePlot } from '../../test/uplotMock';
import { GPX_TRACK } from '../../test/fixtures/routes';
import { renderRoute } from '../../test/render';
import { decodeToLonLat } from '../../lib/geo/polyline';

afterEach(() => {
  resetMapMock();
  FakePlot.instances = [];
});

function gpxFile(): File {
  return new File([GPX_TRACK], 'prionia.gpx', { type: 'application/gpx+xml' });
}

describe('/plan', () => {
  it('shows the empty state with both input modes', async () => {
    renderRoute('/plan');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Plan a route' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'File' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Two waypoints' })).toBeInTheDocument();
    expect(screen.getByText(/No route yet/)).toBeInTheDocument();
  });

  it('uploads a GPX, posts the full-resolution polyline and stores the simplified one in #r', async () => {
    let body: unknown = null;
    server.use(
      http.post('*/api/routes/analyze', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(routeOk);
      }),
    );
    const { user, router } = renderRoute('/plan');
    await screen.findByRole('heading', { level: 1, name: 'Plan a route' });
    await user.upload(screen.getByTestId('route-file'), gpxFile());

    const result = await screen.findByTestId('route-result');
    // Full resolution: all 4 track points, no client-side simplification.
    const posted = body as { polyline: string };
    expect(decodeToLonLat(posted.polyline)).toHaveLength(4);
    expect(router.state.location.hash).toBe(`#r=${encodeURIComponent(routeOk.polyline)}`);

    expect(within(result).getByText('Distance')).toBeInTheDocument();
    expect(within(result).getByText('10.6')).toBeInTheDocument();
    expect(screen.getByTestId('time-range')).toHaveTextContent('5 h 15 – 5 h 45');
    expect(screen.getByText('Naismith')).toBeInTheDocument();
    expect(screen.getByTestId('grade-code')).toHaveTextContent('T4');
    expect(within(screen.getByTestId('exposed-list')).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByTestId('file-chip')).toHaveTextContent('4,123 points → 312 simplified');
    expect(
      screen.getByRole('link', { name: 'Build trip briefing' }).getAttribute('href'),
    ).toContain('/briefing#r=');
    expect(screen.getByRole('link', { name: 'Check summit window' })).toBeInTheDocument();
    expect(
      screen.getByText('© OpenStreetMap contributors', {
        selector: 'a[href*="openstreetmap.org/copyright"][class="underline text-accent"]',
      }),
    ).toBeInTheDocument();

    // The route is drawn on the map, coloured by band.
    await waitFor(() => expect(FakeMap.instances.at(-1)?.getSource('route')).toBeDefined());
  });

  it('restores the analysis from the URL fragment on reload', async () => {
    renderRoute(`/plan#r=${encodeURIComponent(routeOk.polyline)}`);
    expect(await screen.findByTestId('route-result')).toBeInTheDocument();
    expect(screen.getByTestId('grade-code')).toHaveTextContent('T4');
  });

  it('hovering the profile moves the map marker', async () => {
    renderRoute(`/plan#r=${encodeURIComponent(routeOk.polyline)}`);
    await screen.findByTestId('route-result');
    await waitFor(() => expect(FakePlot.instances.length).toBeGreaterThan(0));
    const plot = FakePlot.instances.at(-1);
    act(() => plot?.hover(10));
    await waitFor(() => expect(FakeMarker.instances.at(-1)?.lngLat).not.toBeNull());
    const first = FakeMarker.instances.at(-1)?.lngLat;
    // Keyboard alternative: the slider moves it too.
    fireEvent.change(screen.getByRole('slider', { name: 'Position along route' }), {
      target: { value: '0' },
    });
    await waitFor(() => expect(FakeMarker.instances.at(-1)?.lngLat).not.toEqual(first));
  });

  it('shows the server error for an out-of-area route', async () => {
    setScenario('out_of_area');
    const { user } = renderRoute('/plan');
    await screen.findByRole('heading', { level: 1, name: 'Plan a route' });
    await user.upload(screen.getByTestId('route-file'), gpxFile());
    expect(await screen.findByRole('alert')).toHaveTextContent('outside Greece');
  });

  it('shows a parse error for a file without a track', async () => {
    const { user } = renderRoute('/plan');
    await screen.findByRole('heading', { level: 1, name: 'Plan a route' });
    await user.upload(screen.getByTestId('route-file'), new File(['<gpx></gpx>'], 'empty.gpx'));
    expect(await screen.findByRole('alert')).toHaveTextContent('No track or route line');
  });

  it('analyses two waypoints entered as coordinates', async () => {
    let body: unknown = null;
    server.use(
      http.post('*/api/routes/analyze', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(routeOk);
      }),
    );
    const { user } = renderRoute('/plan');
    await screen.findByRole('heading', { level: 1, name: 'Plan a route' });
    await user.click(screen.getByRole('radio', { name: 'Two waypoints' }));
    const [fromLat, toLat] = screen.getAllByLabelText('Latitude');
    const [fromLon, toLon] = screen.getAllByLabelText('Longitude');
    if (!fromLat || !toLat || !fromLon || !toLon) throw new Error('inputs');
    await user.type(fromLat, '40.0800');
    await user.type(fromLon, '22.4200');
    await user.type(toLat, '40.0857');
    await user.type(toLon, '22.3586');
    await user.click(screen.getByRole('button', { name: 'Analyse route' }));
    expect(await screen.findByTestId('route-result')).toBeInTheDocument();
    expect(body).toEqual({ from: { lat: 40.08, lon: 22.42 }, to: { lat: 40.0857, lon: 22.3586 } });
  });

  it('shows a loading state while analysing', async () => {
    server.use(http.post('*/api/routes/analyze', () => new Promise<never>(() => undefined)));
    const { user } = renderRoute('/plan');
    await screen.findByRole('heading', { level: 1, name: 'Plan a route' });
    await user.upload(screen.getByTestId('route-file'), gpxFile());
    expect(await screen.findByRole('status')).toHaveTextContent('Analysing the route');
  });
});
