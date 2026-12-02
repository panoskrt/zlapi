import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import routeOk from '@contracts/examples/analyzeRoute.ok.json';
import { server } from '../../mocks/node';
import { setScenario } from '../../mocks/scenario';
import { addDays, todayInAthens } from '../../lib/format';
import { listTrips } from '../../lib/offline/store';
import { useTrip } from '../../state/trip';
import { el } from '../../test/dom';
import { renderRoute } from '../../test/render';

const date = addDays(todayInAthens(), 1);
const hash = `#r=${encodeURIComponent(routeOk.polyline)}&d=${date}&t=06:30`;

afterEach(() => server.events.removeAllListeners());

async function ready() {
  return screen.findByText('Looks good');
}

describe('/briefing', () => {
  it('asks for a route when there is no trip', async () => {
    renderRoute('/briefing');
    expect(await screen.findByText('No trip yet')).toBeInTheDocument();
    expect(screen.getByText(/Plan a route first/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Plan a route' })).toHaveAttribute('href', '/plan');
  });

  it('renders the whole briefing from a shared link', async () => {
    let body: unknown = null;
    server.events.on('request:start', async ({ request }) => {
      if (request.url.endsWith('/api/briefings')) body = await request.clone().json();
    });
    renderRoute(`/briefing${hash}`);
    await ready();
    expect(body).toEqual({ polyline: routeOk.polyline, date, startTime: '06:30' });

    expect(screen.getByRole('heading', { level: 1, name: 'My trip' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
    expect(screen.getByText(/start 06:30 · 10\.6 km · T4/)).toBeInTheDocument();
    expect(screen.getByText('Good conditions expected.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print A4' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^Save offline \(/ })).toBeEnabled();

    const stages = screen.getAllByRole('article');
    expect(stages).toHaveLength(4);
    for (const name of ['Plan', 'Decide', 'Stay safe', 'Get help'])
      expect(screen.getByRole('heading', { level: 2, name: new RegExp(name) })).toBeInTheDocument();
    expect(within(el(stages[3])).getByRole('link', { name: /112/ })).toHaveAttribute(
      'href',
      'tel:112',
    );

    const schedule = screen.getByRole('heading', { name: 'Suggested schedule' })
      .nextElementSibling as HTMLElement;
    expect(within(schedule).getAllByRole('listitem')).toHaveLength(5);
    expect(within(schedule).getByText('Turn back by')).toBeInTheDocument();
    expect(within(schedule).getByText('16:05')).toBeInTheDocument();

    expect(screen.getByText('Advisory only.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '© EFFIS / Copernicus EMS' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Map of My trip' })).toBeInTheDocument();
  });

  it('explains the score behind a weather-details toggle', async () => {
    const { user } = renderRoute(`/briefing${hash}`);
    await ready();
    expect(screen.getByText('Points lost to: Precipitation −5')).toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: 'Show weather details' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('heading', { name: 'Why this score' })).not.toBeInTheDocument();

    await user.click(toggle);
    const hide = screen.getByRole('button', { name: 'Hide weather details' });
    expect(hide).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { name: 'Why this score' })).toBeInTheDocument();
    expect(screen.getByText('100 − 5 = 95')).toBeInTheDocument();
    expect(
      screen.getByText(/Strongest gust at summit altitude\. Caution above 50 km\/h/),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'The day at a glance' })).toBeInTheDocument();
    expect(
      screen.getByRole('table', { name: /Hourly forecast at summit altitude/ }),
    ).toBeInTheDocument();

    await user.click(hide);
    expect(screen.queryByRole('heading', { name: 'Why this score' })).not.toBeInTheDocument();
  });

  it('marks a degraded fire section', async () => {
    setScenario('fire_degraded');
    renderRoute(`/briefing${hash}`);
    await ready();
    expect(screen.getByText('Fire danger data is currently unavailable.')).toBeInTheDocument();
    const safety = screen.getByRole('heading', { level: 2, name: /Stay safe/ }).closest('article');
    expect(within(el(safety)).getAllByText('Unavailable').length).toBeGreaterThan(0);
  });

  it('saves the briefing and rescue context on the device', async () => {
    const { user } = renderRoute(`/briefing${hash}`);
    await ready();
    await user.click(screen.getByRole('button', { name: /^Save offline \(/ }));
    expect(await screen.findByText(/^Saved on this device/)).toBeInTheDocument();
    const trips = await listTrips();
    expect(trips).toHaveLength(1);
    expect(trips[0]).toMatchObject({ date, startTime: '06:30', name: 'My trip' });
    expect(trips[0]?.briefing?.verdict).toBe('go');
    expect(trips[0]?.rescue?.emergencyNumber).toBe('112');
  });

  it('copies the link', async () => {
    const { user } = renderRoute(`/briefing${hash}`);
    await ready();
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(await screen.findByRole('button', { name: 'Link copied' })).toBeInTheDocument();
  });

  it('changing the start time updates the trip and the shareable link', async () => {
    const { router } = renderRoute(`/briefing${hash}`);
    await ready();
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '08:15' } });
    expect(useTrip.getState().startTime).toBe('08:15');
    await waitFor(() => expect(router.state.location.hash).toContain('t=08%3A15'));
    expect(await screen.findByText(/start 08:15/)).toBeInTheDocument();
  });

  it('shows a loading state', async () => {
    server.use(http.post('*/api/briefings', () => new Promise<never>(() => undefined)));
    renderRoute(`/briefing${hash}`);
    expect(
      await screen.findByRole('status', { name: 'Building your briefing…' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Save offline/ })).toBeDisabled();
  });

  it('shows an error state with retry', async () => {
    setScenario('error');
    renderRoute(`/briefing${hash}`);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('temporarily unavailable');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
