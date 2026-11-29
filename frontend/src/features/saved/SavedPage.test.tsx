import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { exportTrips, listTrips, putTrip, type SavedTrip } from '../../lib/offline/store';
import { renderRoute } from '../../test/render';

const trip: SavedTrip = {
  id: 't1',
  name: 'Mytikas · Thu 2 Jul',
  savedAt: '2026-07-01T10:00:00+03:00',
  polyline: 'o~rsFqgwfC',
  date: '2026-07-02',
  startTime: '06:30',
  summitId: 'olympus-mytikas',
  distanceKm: 10.6,
  briefing: null,
  rescue: null,
  rescueSavedAt: null,
  tileArea: {
    bbox: [22, 40, 22.4, 40.2],
    bytes: 3 * 1024 * 1024,
    savedAt: '2026-07-01T10:00:00+03:00',
  },
};

describe('/saved', () => {
  it('shows the empty state', async () => {
    renderRoute('/saved');
    expect(await screen.findByText(/No saved trips yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export JSON' })).toBeDisabled();
  });

  it('lists trips with open and delete', async () => {
    await putTrip(trip);
    const { user } = renderRoute('/saved');
    expect(await screen.findByText('Mytikas · Thu 2 Jul')).toBeInTheDocument();
    expect(screen.getByText('Map 3.0 MB')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open' }).getAttribute('href')).toBe(
      '/briefing#r=o~rsFqgwfC&d=2026-07-02&t=06%3A30&s=olympus-mytikas',
    );
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Delete “Mytikas · Thu 2 Jul”' }));
    expect(await screen.findByText(/No saved trips yet/)).toBeInTheDocument();
    expect(await listTrips()).toHaveLength(0);
  });

  it('exports and imports JSON', async () => {
    await putTrip(trip);
    const exported = await exportTrips();
    const createObjectURL = vi.fn(() => 'blob:x');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const { user } = renderRoute('/saved');
    await screen.findByText('Mytikas · Thu 2 Jul');
    await user.click(screen.getByRole('button', { name: 'Export JSON' }));
    await waitFor(() => expect(createObjectURL).toHaveBeenCalled());

    const file = new File(
      [JSON.stringify({ ...exported, trips: [{ ...trip, id: 't2', name: 'Imported trip' }] })],
      'trips.json',
      { type: 'application/json' },
    );
    await user.upload(screen.getByTestId('import-file'), file);
    expect(await screen.findByText('Imported 1 trip.')).toBeInTheDocument();
    expect(await screen.findByText('Imported trip')).toBeInTheDocument();

    await user.upload(
      screen.getByTestId('import-file'),
      new File(['{"nope":1}'], 'bad.json', { type: 'application/json' }),
    );
    expect(await screen.findByText('That file is not a zlAPI trips export.')).toBeInTheDocument();
  });
});
