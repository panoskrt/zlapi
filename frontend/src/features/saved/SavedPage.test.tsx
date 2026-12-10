import briefingOk from '@contracts/examples/createBriefing.ok.json';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import type { Briefing } from '../briefing/api';
import { server } from '../../mocks/node';
import {
  exportTrips,
  listSummits,
  listTrips,
  putSummit,
  putTrip,
  type SavedTrip,
} from '../../lib/offline/store';
import { addDays, todayInAthens } from '../../lib/format';
import { useTrip } from '../../state/trip';
import { el } from '../../test/dom';
import { renderRoute } from '../../test/render';

const trip: SavedTrip = {
  id: 't1',
  name: 'Mytikas day',
  savedAt: '2026-07-01T10:00:00+03:00',
  polyline: 'o~rsFqgwfC',
  date: addDays(todayInAthens(), 2),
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
  it('shows the empty states', async () => {
    renderRoute('/saved');
    expect(await screen.findByText(/No saved trips yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Plan a route' })).toHaveAttribute('href', '/plan');
    expect(screen.getByText('No saved summits.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Saved trips' })).toBeInTheDocument();
  });

  it('lists a trip with what was saved and opens it as the current trip', async () => {
    await putTrip(trip);
    const { user, router } = renderRoute('/saved');
    const card = el(
      (await screen.findByRole('heading', { name: 'Mytikas day' })).closest('article'),
    );
    expect(within(card).getByText(/06:30 · 10\.6 km/)).toBeInTheDocument();
    expect(within(card).getByText('No briefing')).toBeInTheDocument();
    expect(within(card).getByText('No rescue context')).toBeInTheDocument();
    expect(within(card).getByText(/^Map 3(\.0)? MB$/)).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Open' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/briefing'));
    expect(useTrip.getState()).toMatchObject({
      polyline: trip.polyline,
      name: trip.name,
      date: trip.date,
      startTime: '06:30',
      summitId: 'olympus-mytikas',
    });
  });

  it('opens the saved briefing when the server cannot be reached', async () => {
    server.use(http.post('*/api/briefings', () => HttpResponse.error()));
    await putTrip({ ...trip, briefing: briefingOk as Briefing });
    const { user } = renderRoute('/saved');
    const card = el(
      (await screen.findByRole('heading', { name: 'Mytikas day' })).closest('article'),
    );
    await user.click(within(card).getByRole('button', { name: 'Open' }));
    expect(
      await screen.findByText(
        /^Offline or the server cannot be reached: showing the briefing saved on/,
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(4);
  });

  it('deletes a trip after confirmation', async () => {
    await putTrip(trip);
    const { user } = renderRoute('/saved');
    await screen.findByRole('heading', { name: 'Mytikas day' });
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await user.click(screen.getByRole('button', { name: 'Delete “Mytikas day”' }));
    expect(await screen.findByText(/No saved trips yet/)).toBeInTheDocument();
    expect(await listTrips()).toHaveLength(0);
  });

  it('exports and imports JSON', async () => {
    await putTrip(trip);
    const exported = await exportTrips();
    const createObjectURL = vi.fn(() => 'blob:x');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const { user } = renderRoute('/saved');
    await screen.findByRole('heading', { name: 'Mytikas day' });
    await user.click(screen.getByRole('button', { name: 'Export JSON' }));
    await waitFor(() => expect(createObjectURL).toHaveBeenCalled());
    expect(click).toHaveBeenCalled();
    click.mockRestore();

    const file = new File(
      [JSON.stringify({ ...exported, trips: [{ ...trip, id: 't2', name: 'Imported trip' }] })],
      'trips.json',
      { type: 'application/json' },
    );
    await user.upload(screen.getByLabelText('Import JSON', { selector: 'input' }), file);
    expect(await screen.findByText('Imported 1 trip.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Imported trip' })).toBeInTheDocument();

    await user.upload(
      screen.getByLabelText('Import JSON', { selector: 'input' }),
      new File(['{"nope":1}'], 'bad.json', { type: 'application/json' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That file is not a zlAPI trips export.',
    );
  });

  it('lists saved summits and removes one', async () => {
    await putSummit({
      id: 'smolikas',
      names: { el: 'Σμόλικας', en: 'Smolikas' },
      altM: 2637,
      savedAt: '2026-07-01T10:00:00+03:00',
    });
    const { user } = renderRoute('/saved');
    expect(await screen.findByRole('link', { name: /Smolikas/ })).toHaveAttribute(
      'href',
      '/summits/smolikas',
    );
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText('No saved summits.')).toBeInTheDocument();
    expect(await listSummits()).toHaveLength(0);
  });
});
