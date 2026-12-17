import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import routesOk from '@contracts/examples/getSuggestedRoutes.ok.json';
import { server } from '../../mocks/node';
import { useTrip } from '../../state/trip';
import { Map as FakeMap } from '../../test/maplibreMock';
import { renderRoute } from '../../test/render';

const panel = () => screen.getByRole('region', { name: 'Suggested routes' });

function routeFeatures(): unknown[] {
  const data = FakeMap.instances.at(-1)?.getSource('route')?.data as
    { features: unknown[] } | undefined;
  return data?.features ?? [];
}

describe('/summits/:id suggested routes', () => {
  it('lists routes with start, side, distance, ascent, time and grade', async () => {
    renderRoute('/summits/olympus-mytikas');
    const option = await screen.findByRole('button', { name: /From Prionia/ });
    expect(option).toHaveTextContent('Trailhead');
    expect(option).toHaveTextContent('1,100 m');
    expect(option).toHaveTextContent('E side');
    expect(option).toHaveTextContent('T2');
    const item = option.closest('li') as HTMLElement;
    expect(within(item).getByText('2.1')).toBeInTheDocument();
    expect(within(item).getByText(/55 min–1 h 15/)).toBeInTheDocument();
    expect(within(panel()).getByRole('link', { name: /openrouteservice/ })).toBeInTheDocument();
  });

  it('shows the picked route on the map and hides it again', async () => {
    const { user } = renderRoute('/summits/olympus-mytikas');
    const option = await screen.findByRole('button', { name: /From Prionia/ });
    expect(routeFeatures()).toHaveLength(0);

    await user.click(option);
    expect(option).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(routeFeatures().length).toBeGreaterThan(0));

    await user.click(option);
    expect(option).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() => expect(routeFeatures()).toHaveLength(0));
  });

  it('opens a route in Plan as the trip', async () => {
    const { user, router } = renderRoute('/summits/olympus-mytikas');
    await user.click(await screen.findByRole('button', { name: 'Open in Plan' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/plan'));
    expect(useTrip.getState()).toMatchObject({
      polyline: routesOk.items[0]?.analysis.polyline,
      name: 'Prionia → Mytikas',
      summitId: 'olympus-mytikas',
    });
  });

  it('says so when there is no route, with the reason', async () => {
    server.use(
      http.get('*/api/summits/:id/routes', () =>
        HttpResponse.json({
          ...routesOk,
          items: [],
          meta: { ...routesOk.meta, warnings: ['routes.unavailable'] },
        }),
      ),
    );
    renderRoute('/summits/olympus-mytikas');
    expect(await screen.findByText(/No suggested route for this summit yet/)).toBeInTheDocument();
    expect(
      screen.getByText(/Route finding \(openrouteservice\) is unavailable/),
    ).toBeInTheDocument();
  });

  it('marks routes with a MET Norway profile as rough', async () => {
    const [first] = routesOk.items;
    if (!first) throw new Error('example');
    const warnings = ['elevation.reduced_detail'];
    server.use(
      http.get('*/api/summits/:id/routes', () =>
        HttpResponse.json({
          ...routesOk,
          items: [
            {
              ...first,
              analysis: { ...first.analysis, meta: { ...first.analysis.meta, warnings } },
            },
          ],
          meta: { ...routesOk.meta, warnings },
        }),
      ),
    );
    renderRoute('/summits/olympus-mytikas');
    const option = await screen.findByRole('button', { name: /From Prionia/ });
    expect(option).toHaveTextContent('≈ T2');
    const item = option.closest('li') as HTMLElement;
    expect(within(item).getByText(/≈.*55 min/)).toBeInTheDocument();
    expect(within(panel()).getByText(/heights come from MET Norway \(yr\)/)).toBeInTheDocument();
  });

  it('shows a loading state', async () => {
    server.use(http.get('*/api/summits/:id/routes', () => new Promise<never>(() => undefined)));
    renderRoute('/summits/olympus-mytikas');
    expect(await screen.findByText('Finding routes to the summit…')).toBeInTheDocument();
  });

  it('shows an error with retry', async () => {
    server.use(
      http.get('*/api/summits/:id/routes', () =>
        HttpResponse.json(
          { title: 'Upstream unavailable', status: 503, code: 'upstream.unavailable' },
          { status: 503, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    renderRoute('/summits/olympus-mytikas');
    expect(
      await within(await screen.findByRole('region', { name: 'Suggested routes' })).findByRole(
        'button',
        { name: /Try again|Retry/ },
      ),
    ).toBeInTheDocument();
  });
});
