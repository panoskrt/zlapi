import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useLocation, useNavigate } from 'react-router';
import { buildHash, isDate, isTime, parseHash } from '../lib/hash';
import { todayInAthens } from '../lib/format';

/**
 * The trip the user is working on: one route, one date, one start time (PLAN §1).
 * Lives only on the device (D-05): localStorage plus the shareable URL fragment `#r=…&d=…&t=…&s=…`.
 */
export interface TripState {
  /** Server-simplified encoded polyline (precision 5). */
  polyline: string | null;
  /** Display name, e.g. the file name or "Prionia → Mytikas". */
  name: string | null;
  date: string;
  startTime: string;
  summitId: string | null;
  setRoute: (polyline: string, name: string | null) => void;
  setDate: (date: string) => void;
  setStartTime: (time: string) => void;
  setSummit: (id: string | null) => void;
  clearRoute: () => void;
}

export const DEFAULT_START = '07:00';

const storage = createJSONStorage<Partial<TripState>>(() => {
  try {
    return globalThis.localStorage;
  } catch {
    return {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    };
  }
});

export const useTrip = create<TripState>()(
  persist(
    (set) => ({
      polyline: null,
      name: null,
      date: todayInAthens(),
      startTime: DEFAULT_START,
      summitId: null,
      setRoute: (polyline, name) => set({ polyline, name }),
      setDate: (date) => set({ date }),
      setStartTime: (startTime) => set({ startTime }),
      setSummit: (summitId) => set({ summitId }),
      clearRoute: () => set({ polyline: null, name: null, summitId: null }),
    }),
    {
      name: 'zlapi.trip',
      storage,
      partialize: ({ polyline, name, date, startTime, summitId }) => ({
        polyline,
        name,
        date,
        startTime,
        summitId,
      }),
      // A date in the past is useless for forecasts: roll it forward to today on load.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<TripState>;
        const today = todayInAthens();
        return { ...current, ...p, date: p.date && p.date >= today ? p.date : today };
      },
    },
  ),
);

/**
 * Two-way sync between the trip and the URL fragment on pages that share a trip (Plan, Briefing):
 * a shared link loads its trip; later changes update the fragment without adding history entries.
 */
export function useTripHashSync(): void {
  const location = useLocation();
  const navigate = useNavigate();
  const { polyline, date, startTime, summitId } = useTrip();
  // On first render an incoming link wins: don't overwrite it with the previously stored trip.
  const skipFirstWrite = useRef(parseHash(location.hash).r !== undefined);
  // Fragments this hook wrote itself. Router updates land asynchronously, so a write can arrive after
  // a later change (e.g. "New route"); it must not be read back as an incoming link.
  const written = useRef(new Set<string>());
  const routerHash = useRef(location.hash);
  useEffect(() => {
    routerHash.current = location.hash; // runs before the effects below
  });

  // Incoming link → store (once per fragment).
  useEffect(() => {
    if (written.current.has(location.hash)) return;
    const h = parseHash(location.hash);
    if (!h.r) return;
    const s = useTrip.getState();
    if (h.r !== s.polyline) s.setRoute(h.r, s.polyline === h.r ? s.name : null);
    if (isDate(h.d) && h.d >= todayInAthens()) s.setDate(h.d);
    if (isTime(h.t)) s.setStartTime(h.t);
    if (h.s) s.setSummit(h.s);
  }, [location.hash]);

  // Store → fragment.
  useEffect(() => {
    if (skipFirstWrite.current) {
      skipFirstWrite.current = false;
      return;
    }
    // Read fresh state (not this render's closure) so an incoming link applied above is never reverted.
    const s = useTrip.getState();
    const next = s.polyline
      ? buildHash({ r: s.polyline, d: s.date, t: s.startTime, s: s.summitId ?? undefined })
      : '';
    const current = routerHash.current;
    if (next !== current && (next !== '' || current !== '')) {
      written.current.add(next);
      void navigate(
        { pathname: location.pathname, search: location.search, hash: next },
        { replace: true },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [polyline, date, startTime, summitId]);
}
