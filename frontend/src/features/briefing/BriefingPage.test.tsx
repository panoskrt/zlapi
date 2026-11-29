import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import routeOk from '@contracts/examples/analyzeRoute.ok.json';
import { server } from '../../mocks/node';
import { setScenario } from '../../mocks/scenario';
import { listTrips } from '../../lib/offline/store';
import { renderRoute } from '../../test/render';

const hash = `#r=${encodeURIComponent(routeOk.polyline)}&d=2026-07-02&t=06:30`;

describe('/briefing', () => {
  it('asks for a route when there is none', async () => {
    renderRoute('/briefing');
    expect(await screen.findByText(/No route yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Plan' })).toHaveAttribute('href', '/plan');
  });

  it('renders every briefing element from the shareable URL', async () => {
    let body: unknown = null;
    server.events.on('request:start', async ({ request }) => {
      if (request.url.endsWith('/api/briefings')) body = await request.clone().json();
    });
    renderRoute(`/briefing${hash}`);
    expect(await screen.findByTestId('verdict-banner')).toHaveTextContent(
      'Go — conditions look suitable',
    );
    expect(body).toEqual({ polyline: routeOk.polyline, date: '2026-07-02', startTime: '06:30' });
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
    expect(screen.getByTestId('briefing-meta')).toHaveTextContent('start 06:30 · 10.6 km');
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print A4' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save offline \(/ })).toBeInTheDocument();
    expect(screen.getByTestId('save-size')).toHaveTextContent('tiles');
    expect(screen.getByTestId('advisory')).toBeInTheDocument();
    const stages = screen.getByTestId('stage-cards');
    expect(within(stages).getAllByRole('article')).toHaveLength(4);
    expect(within(stages).getByRole('heading', { name: 'Get help' })).toBeInTheDocument();
    const schedule = screen.getByTestId('schedule');
    expect(within(schedule).getAllByRole('listitem')).toHaveLength(5);
    expect(schedule.querySelector('[data-code="turnaround"]')).toHaveTextContent(
      '16:05 Turnaround time',
    );
    expect(screen.getAllByTestId('disclaimer').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText('Data sources')).toHaveTextContent('EFFIS / Copernicus EMS');
    server.events.removeAllListeners();
  });

  it('handles a degraded fire section (fire: null)', async () => {
    setScenario('fire_degraded');
    renderRoute(`/briefing${hash}`);
    await screen.findByTestId('verdict-banner');
    expect(screen.getAllByText('Fire danger is unavailable or incomplete.').length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText('Fire danger data is currently unavailable.')).toBeInTheDocument();
    expect(within(screen.getByTestId('stage-cards')).getByText('Unavailable')).toBeInTheDocument();
  });

  it('saves the briefing and rescue context offline', async () => {
    const { user } = renderRoute(`/briefing${hash}`);
    await screen.findByTestId('verdict-banner');
    await user.click(screen.getByRole('button', { name: /Save offline \(/ }));
    expect(await screen.findByText('Saved on this device.')).toBeInTheDocument();
    const trips = await listTrips();
    expect(trips).toHaveLength(1);
    expect(trips[0]?.briefing?.verdict).toBe('go');
    expect(trips[0]?.rescue?.emergencyNumber).toBe('112');
    expect(trips[0]?.startTime).toBe('06:30');
  });

  it('shows an error state', async () => {
    setScenario('error');
    renderRoute(`/briefing${hash}`);
    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
  });

  it('shows a loading state', async () => {
    server.use(http.post('*/api/briefings', () => new Promise<never>(() => undefined)));
    renderRoute(`/briefing${hash}`);
    expect(await screen.findByText('Building the briefing…')).toBeInTheDocument();
  });

  it('changing the start time updates the shareable URL', async () => {
    const { router } = renderRoute(`/briefing${hash}`);
    await screen.findByTestId('verdict-banner');
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '08:15' } });
    await waitFor(() => expect(router.state.location.hash).toContain('t=08%3A15'));
  });
});
