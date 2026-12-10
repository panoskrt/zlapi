import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import routeOk from '@contracts/examples/analyzeRoute.ok.json';
import summitsOk from '@contracts/examples/listSummits.ok.json';
import { server } from '../../mocks/node';
import { setScenario } from '../../mocks/scenario';
import { addDays, todayInAthens } from '../../lib/format';
import { listSummits } from '../../lib/offline/store';
import { useTrip } from '../../state/trip';
import { Map as FakeMap } from '../../test/maplibreMock';
import { renderRoute } from '../../test/render';

const featuredList = () =>
  screen.getByRole('heading', { name: 'Featured summits' }).nextElementSibling as HTMLElement;

describe('/summits', () => {
  it('lists featured summits and searches accent-insensitively', async () => {
    const { user } = renderRoute('/summits');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Is the summit a go?' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(within(featuredList()).getAllByRole('link')).toHaveLength(3));
    expect(within(featuredList()).getByRole('link', { name: /Mytikas/ })).toHaveAttribute(
      'href',
      '/summits/olympus-mytikas',
    );

    await user.type(screen.getByRole('searchbox', { name: 'Search summits' }), 'γκαμηλα');
    const heading = await screen.findByRole('heading', { name: 'Search results' });
    await waitFor(() =>
      expect(within(heading.nextElementSibling as HTMLElement).getAllByRole('link')).toHaveLength(
        1,
      ),
    );
    expect(screen.getByRole('link', { name: /Gamila/ })).toHaveAttribute(
      'href',
      '/summits/tymfi-gamila',
    );
  });

  it('says so when nothing matches', async () => {
    const { user } = renderRoute('/summits');
    await screen.findByRole('link', { name: /Mytikas/ });
    await user.type(screen.getByRole('searchbox', { name: 'Search summits' }), 'zzz');
    expect(await screen.findByText(/No summit matches that name/)).toBeInTheDocument();
  });

  it('highlights the summit of the current trip', async () => {
    useTrip.getState().setSummit('smolikas');
    renderRoute('/summits');
    const links = await screen.findAllByRole('link', { name: /Smolikas/ });
    expect(links[0]).toHaveTextContent('your trip');
  });

  it('opens a summit from the map', async () => {
    const { router } = renderRoute('/summits');
    await screen.findByRole('link', { name: /Mytikas/ });
    await waitFor(() => {
      const pts = FakeMap.instances.at(-1)?.getSource('points')?.data as
        { features: unknown[] } | undefined;
      expect(pts?.features).toHaveLength(3);
    });
    const map = FakeMap.instances.at(-1);
    if (!map) throw new Error('map');
    map.renderedFeatures = [{ properties: { id: 'smolikas' } }];
    map.click(20.9, 40.1);
    await waitFor(() => expect(router.state.location.pathname).toBe('/summits/smolikas'));
  });

  it('shows more peaks as the map zooms in', async () => {
    const minor = {
      ...summitsOk.items[0],
      id: 'olympus-skolio',
      names: { el: 'Σκολιό', en: 'Skolio' },
      altM: 2911,
      featured: false,
      lon: 22.355,
      lat: 40.081,
    };
    server.use(
      http.get('*/api/summits', ({ request }) => {
        const url = new URL(request.url);
        if (!url.searchParams.has('bbox')) return undefined; // the default handler answers
        return HttpResponse.json({ ...summitsOk, items: [summitsOk.items[0], minor] });
      }),
    );
    renderRoute('/summits');
    await screen.findByRole('link', { name: /Mytikas/ });
    const map = FakeMap.instances.at(-1);
    if (!map) throw new Error('map');
    const features = () =>
      (map.getSource('points')?.data as { features: { properties: Record<string, unknown> }[] })
        .features;
    await waitFor(() => expect(features()).toHaveLength(3));

    // Zoomed out over Greece: featured summits only, no request for the visible area.
    expect(features().some((f) => f.properties.kind === 'peak')).toBe(false);

    map.zoom = 11;
    map.center = { lng: 22.36, lat: 40.08 };
    map.emit('moveend', {});
    await waitFor(() => expect(features()).toHaveLength(4));
    const peak = features().find((f) => f.properties.id === 'olympus-skolio');
    expect(peak?.properties.kind).toBe('peak');
  });

  it('shows a loading state', async () => {
    server.use(http.get('*/api/summits', () => new Promise<never>(() => undefined)));
    renderRoute('/summits');
    expect(await screen.findByRole('status', { name: 'Loading…' })).toBeInTheDocument();
  });

  it('shows an error state with retry', async () => {
    setScenario('error');
    renderRoute('/summits');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('temporarily unavailable');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('/summits/:id', () => {
  it('renders the go window with score, reasons, hourly table, disclaimer and sources', async () => {
    const today = todayInAthens();
    renderRoute(`/summits/olympus-mytikas?date=${today}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Mytikas' })).toBeInTheDocument();
    expect(screen.getByText('2,918 m')).toBeInTheDocument();

    const strip = screen.getByRole('radiogroup', { name: 'Choose a date' });
    const days = within(strip).getAllByRole('radio');
    expect(days).toHaveLength(5);
    expect(days[0]).toHaveAttribute('aria-checked', 'true');
    expect(days[0]).toHaveTextContent('Today');
    // Default mock cycle: today go, +1 caution, +2 no-go. Verdicts are words, not colours alone.
    await waitFor(() => expect(days[1]).toHaveTextContent('Caution'));
    expect(days[2]).toHaveTextContent('No-go');
    // Each day shows its summit weather, announced as a sentence (go example: 9.5…14.2 °C, gusts 38, 0.3 mm).
    await waitFor(() =>
      expect(days[0]).toHaveTextContent(
        'Temperature 10 to 14 °C, gusts up to 38 km/h, precipitation 0.3 mm.',
      ),
    );

    expect(await screen.findByText('Good conditions expected.')).toBeInTheDocument();
    expect(screen.getByText('95')).toBeInTheDocument();
    expect(screen.getByText('Best window 08:00–17:00')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Why this score' })).toBeInTheDocument();
    expect(screen.getByText('Wind gusts')).toBeInTheDocument();
    expect(screen.getByText('Caution −5')).toBeInTheDocument();
    expect(screen.getByText('100 − 5 = 95')).toBeInTheDocument();
    expect(screen.getByText('Go from 70, Caution from 45, No-go below that.')).toBeInTheDocument();
    expect(
      screen.getByText(/Coldest feels-like temperature .* Poor below -20 °C/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Caution below 1,000 m; Poor below 200 m\./)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'The day at a glance' })).toBeInTheDocument();
    expect(screen.getByText('Strongest gust')).toBeInTheDocument();

    const table = screen.getByRole('table', { name: /Hourly forecast at summit altitude/ });
    expect(within(table).getAllByRole('row').length).toBeGreaterThan(5);
    for (const name of ['Temp °C', 'Feels like °C', 'Gusts km/h', 'Rain mm', 'Thunder %'])
      expect(within(table).getByRole('columnheader', { name })).toBeInTheDocument();
    expect(within(table).getAllByText('(best window)').length).toBeGreaterThan(0);

    expect(screen.getByText('Advisory only.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Read the disclaimer' })).toHaveAttribute(
      'href',
      '/disclaimer',
    );
    expect(screen.getByText(/Forecast fetched/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '© EFFIS / Copernicus EMS' })).toBeInTheDocument();
  });

  it('switches date from the strip and keeps it in the URL', async () => {
    const { user, router } = renderRoute('/summits/olympus-mytikas');
    await screen.findByText('Good conditions expected.');
    const day2 = within(screen.getByRole('radiogroup', { name: 'Choose a date' })).getAllByRole(
      'radio',
    )[2];
    if (!day2) throw new Error('day');
    await user.click(day2);
    expect(day2).toHaveAttribute('aria-checked', 'true');
    expect(router.state.location.search).toBe(`?date=${addDays(todayInAthens(), 2)}`);
    expect(
      await screen.findByText('Thunderstorms are likely — do not go above the tree line.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/No stretch of two or more hours/)).toBeInTheDocument();
    expect(screen.getByText(/A hard limit is crossed/)).toBeInTheDocument();
  });

  it('greys out a stale forecast and says why', async () => {
    setScenario('stale');
    renderRoute('/summits/olympus-mytikas');
    expect(await screen.findByText('Forecast is old')).toBeInTheDocument();
    expect(screen.getByText(/score is greyed out/)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Warnings' })).toHaveTextContent(
      'The forecast is older than expected',
    );
    expect(screen.getByText('95')).toHaveClass('text-muted');
  });

  it('shows typical conditions beyond the forecast horizon', async () => {
    renderRoute(`/summits/olympus-mytikas?date=${addDays(todayInAthens(), 20)}`);
    expect(await screen.findByText('Seasonal outlook')).toBeInTheDocument();
    expect(screen.getByText(/beyond the forecast horizon/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Typical conditions' })).toBeInTheDocument();
    expect(screen.getByText('Max temperature')).toBeInTheDocument();
    expect(screen.getByText('Max wind')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('Why this score')).not.toBeInTheDocument();
    expect(screen.getByText('Advisory only.')).toBeInTheDocument();
  });

  it('shows the climatology scenario for a date in range', async () => {
    setScenario('climatology');
    renderRoute('/summits/olympus-mytikas');
    expect(await screen.findByRole('heading', { name: 'Typical conditions' })).toBeInTheDocument();
    expect(
      screen.getByText('Beyond the forecast range: seasonal outlook only.'),
    ).toBeInTheDocument();
  });

  it('saves and unsaves the summit on this device', async () => {
    const { user } = renderRoute('/summits/olympus-mytikas');
    const save = await screen.findByRole('button', { name: 'Save' });
    expect(save).toHaveAttribute('aria-pressed', 'false');
    await user.click(save);
    expect(await screen.findByRole('button', { name: 'Saved' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(await listSummits()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Saved' }));
    expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(await listSummits()).toHaveLength(0);
  });

  it('suggests planning a route when there is no trip, and links to safety', async () => {
    renderRoute('/summits/olympus-mytikas');
    expect(await screen.findByRole('link', { name: 'Plan a route' })).toHaveAttribute(
      'href',
      '/plan',
    );
    expect(await screen.findByRole('link', { name: 'Wildlife & herds here' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/safety\?lat=40\.\d+&lon=22\.\d+&alt=2918$/),
    );
  });

  it('hands the chosen date to the trip briefing', async () => {
    useTrip.getState().setRoute(routeOk.polyline, 'Mytikas');
    const date = addDays(todayInAthens(), 1);
    const { user, router } = renderRoute(`/summits/smolikas?date=${date}`);
    await user.click(await screen.findByRole('link', { name: 'Briefing for this date' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/briefing'));
    expect(useTrip.getState()).toMatchObject({ date, summitId: 'smolikas' });
  });

  it('shows a loading state for the window', async () => {
    server.use(http.get('*/api/summits/:id/window', () => new Promise<never>(() => undefined)));
    renderRoute('/summits/olympus-mytikas');
    expect(await screen.findByRole('heading', { level: 1, name: 'Mytikas' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading…' })).toBeInTheDocument();
  });

  it('shows an error when the window fails', async () => {
    server.use(
      http.get('*/api/summits/:id/window', () =>
        HttpResponse.json(
          { title: 'x', status: 503, code: 'upstream.unavailable' },
          { status: 503, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    renderRoute('/summits/olympus-mytikas');
    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
  });

  it('shows an error for an unknown summit', async () => {
    renderRoute('/summits/nowhere');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });
});
