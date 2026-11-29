import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import rescueDay from '@contracts/examples/getRescueContext.day.json';
import routeOk from '@contracts/examples/analyzeRoute.ok.json';
import type { Schemas } from '../../api/client';
import { server } from '../../mocks/node';
import { setScenario } from '../../mocks/scenario';
import { putTrip } from '../../lib/offline/store';
import { useTrip } from '../../state/trip';
import { mockGeolocation } from '../../test/geolocation';
import { el } from '../../test/dom';
import { renderRoute } from '../../test/render';

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { value, configurable: true });
}

afterEach(() => {
  setOnline(true);
  server.events.removeAllListeners();
});

const nearestList = () =>
  within(el(screen.getByRole('heading', { name: 'Nearest help' }).parentElement));

async function saveRescue() {
  await putTrip({
    id: 't1',
    name: 'Mytikas',
    savedAt: '2026-07-01T10:00:00+03:00',
    polyline: 'abc',
    date: '2026-07-02',
    startTime: '06:30',
    summitId: null,
    distanceKm: 10.6,
    briefing: null,
    rescue: rescueDay as Schemas['RescueContext'],
    rescueSavedAt: '2026-07-01T10:00:00+03:00',
    tileArea: null,
  });
}

describe('/help', () => {
  it('shows 112, device coordinates in every format, nearest places and a rescue estimate', async () => {
    let altParam: string | null = null;
    server.events.on('request:start', ({ request }) => {
      if (request.url.includes('/api/rescue/context'))
        altParam = new URL(request.url).searchParams.get('alt');
    });
    mockGeolocation({ lat: 40.08391, lon: 22.3627, alt: 2650, accuracy: 12 });
    renderRoute('/help');
    expect(await screen.findByRole('heading', { level: 1, name: 'Get help' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Call 112/ })).toHaveAccessibleDescription(
      /hold for 10 seconds/i,
    );
    expect(screen.getByText('Online')).toBeInTheDocument();

    expect(await screen.findByTestId('coord-decimal')).toHaveTextContent('40.08391, 22.36270');
    expect(screen.getByTestId('coord-egsa')).toHaveTextContent('X 360 258 · Y 4 438 068');
    expect(screen.getByText('40°05′02″N 22°21′46″E')).toBeInTheDocument();
    expect(screen.getByText("From your phone's GPS · ±12 m")).toBeInTheDocument();
    expect(screen.getByText('2,650 m')).toBeInTheDocument();

    const sms = screen.getByRole('link', { name: 'Send by SMS' });
    const body = decodeURIComponent((sms.getAttribute('href') ?? '').replace('sms:?&body=', ''));
    expect(body).toBe(
      'I need help. My position: 40.08391, 22.36270 (ΕΓΣΑ87 X 360 258 · Y 4 438 068)',
    );
    expect(screen.getByRole('button', { name: 'Copy all formats' })).toBeInTheDocument();

    expect(await nearestList().findByText('Spilios Agapitos refuge (A)')).toBeInTheDocument();
    expect(nearestList().getAllByRole('listitem')).toHaveLength(4);
    expect(nearestList().getByText('Road access')).toBeInTheDocument();
    expect(nearestList().getByText(/E 112° · ~/)).toBeInTheDocument();
    expect(screen.getByText('3.5–5.5 h')).toBeInTheDocument();
    expect(
      screen.getByText('A helicopter may be possible, depending on weather.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Advisory only.')).toBeInTheDocument();
    expect(screen.getByText(/data updated/)).toBeInTheDocument();
    await waitFor(() => expect(altParam).toBe('2650'));
  });

  it('copies all coordinate formats', async () => {
    mockGeolocation({ lat: 40.08391, lon: 22.3627 });
    const { user } = renderRoute('/help');
    await user.click(await screen.findByRole('button', { name: 'Copy all formats' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    // user-event provides the clipboard stub.
    const copied = await navigator.clipboard.readText();
    expect(copied).toContain('40.08391, 22.36270');
    expect(copied).toContain('ΕΓΣΑ87 X 360 258 · Y 4 438 068');
  });

  it('shows the night helicopter outlook', async () => {
    setScenario('night');
    mockGeolocation({ lat: 40.08, lon: 22.36 });
    renderRoute('/help');
    expect(await screen.findByText('A helicopter is unlikely at night.')).toBeInTheDocument();
  });

  it('explains a denied permission and offers manual entry', async () => {
    mockGeolocation(null);
    const { user } = renderRoute('/help');
    expect(await screen.findByText('Location permission was denied.')).toBeInTheDocument();
    expect(screen.getByText(/Your position is not available yet/)).toBeInTheDocument();
    expect(screen.getByText('Set a position to see an estimate.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Latitude'), '40.1');
    await user.type(screen.getByLabelText('Longitude'), '22.4');
    expect(await screen.findByText('Entered by hand')).toBeInTheDocument();
    expect(screen.getByTestId('coord-decimal')).toHaveTextContent('40.10000, 22.40000');
    expect(await nearestList().findByText('Prionia')).toBeInTheDocument();
  });

  it('ignores manual coordinates outside Greece', async () => {
    mockGeolocation(null);
    const { user } = renderRoute('/help');
    await user.type(await screen.findByLabelText('Latitude'), '51.5');
    await user.type(screen.getByLabelText('Longitude'), '-0.1');
    expect(screen.queryByTestId('coord-decimal')).not.toBeInTheDocument();
  });

  it('falls back to the high point of the planned route without GPS', async () => {
    mockGeolocation(null);
    useTrip.getState().setRoute(routeOk.polyline, 'Mytikas');
    renderRoute('/help');
    expect(
      await screen.findByText('Highest point of your planned route (not your live position)'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('coord-decimal')).toHaveTextContent(/^40\.\d{5}, 22\.\d{5}$/);
    expect(screen.getByRole('button', { name: 'Route high point' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('offline: uses the last saved rescue context', async () => {
    setOnline(false);
    mockGeolocation(null);
    await saveRescue();
    renderRoute('/help');
    expect(await screen.findByText(/^Offline · saved/)).toBeInTheDocument();
    expect(await screen.findByText('From the last saved rescue context')).toBeInTheDocument();
    expect(screen.getByTestId('coord-decimal')).toHaveTextContent('40.08391, 22.36270');
    expect(nearestList().getByText('Spilios Agapitos refuge (A)')).toBeInTheDocument();
    expect(screen.getByText('3.5–5.5 h')).toBeInTheDocument();
  });

  it('offline with GPS: device coordinates still work, the saved list is shown', async () => {
    setOnline(false);
    mockGeolocation({ lat: 40.2, lon: 22.1 });
    await saveRescue();
    renderRoute('/help');
    expect(await screen.findByTestId('coord-decimal')).toHaveTextContent('40.20000, 22.10000');
    expect(await nearestList().findByText('Prionia')).toBeInTheDocument();
  });

  it('offline with nothing saved explains how to keep the list', async () => {
    setOnline(false);
    mockGeolocation({ lat: 40.2, lon: 22.1 });
    renderRoute('/help');
    expect(await screen.findByText('Offline')).toBeInTheDocument();
    expect(await screen.findByText(/You are offline\. Save a trip offline/)).toBeInTheDocument();
    expect(screen.getByTestId('coord-decimal')).toHaveTextContent('40.20000, 22.10000');
  });

  it('shows loading while the rescue context loads', async () => {
    server.use(http.get('*/api/rescue/context', () => new Promise<never>(() => undefined)));
    mockGeolocation({ lat: 40.08, lon: 22.36 });
    renderRoute('/help');
    await screen.findByRole('heading', { name: 'Nearest help' });
    expect(await nearestList().findByText('Loading…')).toBeInTheDocument();
  });

  it('keeps the coordinates when the rescue context fails', async () => {
    setScenario('error');
    mockGeolocation({ lat: 40.08, lon: 22.36 });
    renderRoute('/help');
    expect(await screen.findByTestId('coord-decimal')).toHaveTextContent('40.08000, 22.36000');
    // A failed lookup says so (with a retry) instead of asking for a position the user already has.
    expect(await screen.findByRole('alert')).toHaveTextContent(/temporarily unavailable/i);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(
      screen.getByText('No estimate right now: the rescue data could not be loaded.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Set a position to see an estimate.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Call 112/ })).toBeInTheDocument();
  });
});
