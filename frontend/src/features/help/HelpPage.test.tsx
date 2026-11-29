import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import rescueDay from '@contracts/examples/getRescueContext.day.json';
import { server } from '../../mocks/node';
import { setScenario } from '../../mocks/scenario';
import { putTrip } from '../../lib/offline/store';
import { mockGeolocation } from '../../test/geolocation';
import { renderRoute } from '../../test/render';
import type { Schemas } from '../../api/client';

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { value, configurable: true });
}

afterEach(() => setOnline(true));

describe('/help', () => {
  it('shows 112, client-computed coordinates, nearest places and rescue tiles', async () => {
    let altParam: string | null = null;
    server.events.on('request:start', ({ request }) => {
      if (request.url.includes('/api/rescue/context'))
        altParam = new URL(request.url).searchParams.get('alt');
    });
    mockGeolocation({ lat: 40.08391, lon: 22.3627, alt: 2650, accuracy: 12 });
    renderRoute('/help');
    expect(await screen.findByRole('heading', { level: 1, name: 'Get help' })).toBeInTheDocument();
    const call = screen.getByTestId('call-112');
    expect(call).toHaveAttribute('href', 'tel:112');
    expect(call).toHaveTextContent('Call 112');

    const pos = await screen.findByTestId('position');
    expect(pos).toHaveTextContent('40.08391, 22.36270');
    expect(pos).toHaveTextContent('40°05′02″N 22°21′46″E');
    expect(pos).toHaveTextContent('X 360 258 · Y 4 438 068');
    expect(pos).toHaveTextContent('± 12 m');
    expect(pos).toHaveTextContent('2,650 m');

    const sms = screen.getByTestId('sms-link');
    const body = decodeURIComponent((sms.getAttribute('href') ?? '').replace('sms:?body=', ''));
    expect(body).toContain('40.08391, 22.36270');
    expect(body).toContain('X 360 258 · Y 4 438 068');

    const nearest = await screen.findByTestId('nearest');
    expect(within(nearest).getAllByRole('listitem')).toHaveLength(4);
    expect(within(nearest).getByText('Road access')).toBeInTheDocument();
    expect(nearest).toHaveTextContent('112° E');
    expect(screen.getByText('Helicopter: weather dependent')).toBeInTheDocument();
    expect(screen.getAllByTestId('disclaimer').length).toBeGreaterThan(0);
    await waitFor(() => expect(altParam).toBe('2650'));
    server.events.removeAllListeners();
  });

  it('shows the night helicopter outlook', async () => {
    setScenario('night');
    mockGeolocation({ lat: 40.08, lon: 22.36 });
    renderRoute('/help');
    expect(await screen.findByText('Helicopter: unlikely at night')).toBeInTheDocument();
  });

  it('offline: shows device coordinates and the last saved rescue context', async () => {
    setOnline(false);
    mockGeolocation({ lat: 40.08391, lon: 22.3627 });
    await putTrip({
      id: 't1',
      name: 'Mytikas · Thu 2 Jul',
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
    renderRoute('/help');
    expect(await screen.findByTestId('offline-badge')).toHaveTextContent('Offline');
    await waitFor(() => expect(screen.getByTestId('offline-badge')).toHaveTextContent('saved'));
    expect(screen.getByTestId('position')).toHaveTextContent('40.08391, 22.36270');
    expect(await screen.findByTestId('saved-context')).toHaveTextContent('Mytikas · Thu 2 Jul');
    expect(screen.getByTestId('nearest')).toHaveTextContent('Spilios Agapitos refuge (A)');
  });

  it('explains when location is denied', async () => {
    mockGeolocation(null);
    renderRoute('/help');
    expect(await screen.findByText('Location permission was denied.')).toBeInTheDocument();
    expect(screen.getByText(/Allow location access/)).toBeInTheDocument();
  });

  it('shows an error when the rescue context fails and nothing is saved', async () => {
    setScenario('error');
    mockGeolocation({ lat: 40.08, lon: 22.36 });
    renderRoute('/help');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByTestId('position')).toBeInTheDocument();
  });

  it('shows loading while the rescue context loads', async () => {
    server.use(http.get('*/api/rescue/context', () => new Promise<never>(() => undefined)));
    mockGeolocation({ lat: 40.08, lon: 22.36 });
    renderRoute('/help');
    expect(await screen.findByText('Loading…')).toBeInTheDocument();
  });
});
