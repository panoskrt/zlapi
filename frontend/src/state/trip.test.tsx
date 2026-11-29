import { act, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { addDays, todayInAthens } from '../lib/format';
import { DEFAULT_START, useTrip, useTripHashSync } from './trip';

function Probe() {
  useTripHashSync();
  const { hash } = useLocation();
  return <output aria-label="hash">{hash}</output>;
}

function mount(path: string) {
  const router = createMemoryRouter([{ path: '/briefing', element: <Probe /> }], {
    initialEntries: [path],
  });
  render(<RouterProvider router={router} />);
  return router;
}

const tomorrow = addDays(todayInAthens(), 1);

describe('useTripHashSync', () => {
  it('an incoming link wins over the stored trip', async () => {
    useTrip.setState({ polyline: 'stored', name: 'Stored trip', startTime: '09:00' });
    const router = mount(`/briefing#r=shared&d=${tomorrow}&t=06:30&s=smolikas`);
    await waitFor(() => expect(useTrip.getState().polyline).toBe('shared'));
    expect(useTrip.getState()).toMatchObject({
      name: null,
      date: tomorrow,
      startTime: '06:30',
      summitId: 'smolikas',
    });
    // The fragment is not overwritten by the stored trip.
    expect(router.state.location.hash).toBe(`#r=shared&d=${tomorrow}&t=06%3A30&s=smolikas`);
  });

  it('ignores past dates and malformed times in a link', async () => {
    mount('/briefing#r=shared&d=2020-01-01&t=25:99');
    await waitFor(() => expect(useTrip.getState().polyline).toBe('shared'));
    expect(useTrip.getState().date).toBe(todayInAthens());
    expect(useTrip.getState().startTime).toBe(DEFAULT_START);
  });

  it('writes the stored trip to the fragment, and later changes too', async () => {
    useTrip.setState({ polyline: 'abc', date: tomorrow, startTime: '07:00', summitId: null });
    const router = mount('/briefing');
    await waitFor(() => expect(router.state.location.hash).toBe(`#r=abc&d=${tomorrow}&t=07%3A00`));
    act(() => useTrip.getState().setStartTime('08:15'));
    await waitFor(() => expect(router.state.location.hash).toContain('t=08%3A15'));
    expect(screen.getByLabelText('hash')).toHaveTextContent('t=08%3A15');
  });

  it('a late fragment write never brings back a cleared trip', async () => {
    useTrip.setState({ polyline: 'old', date: tomorrow, startTime: '07:00', summitId: null });
    const router = mount('/briefing');
    await waitFor(() => expect(router.state.location.hash).toContain('r=old'));
    // Change the trip and start a new route in the same tick: the first write lands after the clear.
    act(() => {
      useTrip.getState().setStartTime('08:00');
      useTrip.getState().clearRoute();
    });
    await waitFor(() => expect(router.state.location.hash).toBe(''));
    await new Promise((r) => setTimeout(r, 50));
    expect(useTrip.getState().polyline).toBeNull();
    expect(router.state.location.hash).toBe('');
  });

  it('a link opened later (outside the app) still loads its trip', async () => {
    const router = mount('/briefing');
    await act(() => router.navigate(`/briefing#r=fromlink&d=${tomorrow}&t=06:00`));
    await waitFor(() => expect(useTrip.getState().polyline).toBe('fromlink'));
  });

  it('leaves the fragment empty without a trip', () => {
    const router = mount('/briefing');
    expect(router.state.location.hash).toBe('');
  });
});

describe('trip store', () => {
  it('clearRoute keeps the date and start time', () => {
    useTrip.setState({ polyline: 'abc', name: 'n', summitId: 's', startTime: '06:00' });
    useTrip.getState().clearRoute();
    expect(useTrip.getState()).toMatchObject({
      polyline: null,
      name: null,
      summitId: null,
      startTime: '06:00',
    });
  });

  it('persists to localStorage', () => {
    useTrip.getState().setRoute('xyz', 'Persisted');
    const raw = globalThis.localStorage.getItem('zlapi.trip') ?? '';
    expect(JSON.parse(raw)).toMatchObject({ state: { polyline: 'xyz', name: 'Persisted' } });
  });
});
