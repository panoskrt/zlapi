import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { server } from '../../mocks/node';
import { setScenario } from '../../mocks/scenario';
import { Map as FakeMap, resetMapMock } from '../../test/maplibreMock';
import { mockGeolocation } from '../../test/geolocation';
import { renderRoute } from '../../test/render';

afterEach(() => resetMapMock());

describe('/safety', () => {
  it('shows location, herd card, species list, generalization note and sources', async () => {
    renderRoute('/safety?lat=40.08571&lon=22.35861&month=7');
    expect(await screen.findByRole('heading', { level: 1, name: /Stay safe/ })).toBeInTheDocument();
    const herd = await screen.findByTestId('herd-risk');
    expect(herd).toHaveTextContent('Moderate risk');
    expect(screen.getByText('Keep your distance and pass around the flock.')).toBeInTheDocument();
    const species = await screen.findByTestId('species-list');
    const items = within(species)
      .getAllByRole('listitem')
      .filter((li) => li.parentElement === species);
    expect(items).toHaveLength(2);
    expect(within(species).getByText('Brown bear')).toBeInTheDocument();
    expect(within(species).getByText('Ursus arctos')).toBeInTheDocument();
    expect(within(species).getByText('High if close')).toBeInTheDocument();
    expect(within(species).getByRole('meter', { name: 'Presence of Brown bear' })).toHaveAttribute(
      'aria-valuenow',
      '31',
    );
    expect(within(species).getByText('Possible')).toBeInTheDocument();
    expect(screen.getByTestId('generalization-note')).toHaveTextContent('5 × 5 km');
    await waitFor(() => expect(screen.getByTestId('location-line')).toHaveTextContent('E76N887'));
    expect(screen.getByTestId('location-line')).toHaveTextContent('July');
    expect(screen.getByLabelText('Data sources')).toHaveTextContent('GBIF.org');
  });

  it('draws generalized cells on the map with a zoom floor', async () => {
    renderRoute('/safety?lat=40.08571&lon=22.35861&month=7');
    await screen.findByTestId('species-list');
    await waitFor(() =>
      expect(FakeMap.instances.at(-1)?.getLayer('cells-wildlife-fill')).toBeDefined(),
    );
    const map = FakeMap.instances.at(-1);
    expect(map?.getLayer('cells-herd-fill')).toBeDefined();
    expect(map?.minZoom).toBeGreaterThan(8);
  });

  it('uses the device location when asked', async () => {
    mockGeolocation({ lat: 40.1, lon: 22.3, alt: 2100 });
    const { user, router } = renderRoute('/safety');
    await screen.findByTestId('location-line');
    expect(screen.getByTestId('location-line')).toHaveTextContent('Mount Olympus (example)');
    await user.click(screen.getByRole('button', { name: 'Use my location' }));
    await waitFor(() => expect(router.state.location.search).toContain('lat=40.10000'));
    expect(router.state.location.search).toContain('alt=2100');
  });

  it('shows error states', async () => {
    setScenario('error');
    renderRoute('/safety');
    await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
  });

  it('shows loading states', async () => {
    server.use(http.get('*/api/wildlife/species', () => new Promise<never>(() => undefined)));
    server.use(http.get('*/api/safety/animals', () => new Promise<never>(() => undefined)));
    renderRoute('/safety');
    expect((await screen.findAllByRole('status')).length).toBeGreaterThan(0);
  });

  it('shows the GBIF-unavailable warning (degraded)', async () => {
    server.use(
      http.get('*/api/wildlife/species', async () => {
        const base = (await import('@contracts/examples/getWildlifeSpecies.ok.json')).default;
        return HttpResponse.json({
          ...base,
          meta: { ...base.meta, warnings: ['gbif.unavailable'] },
        });
      }),
    );
    renderRoute('/safety');
    expect(await screen.findByText(/GBIF\) are currently unavailable/)).toBeInTheDocument();
  });
});
