import { vi } from 'vitest';

export interface FakeFix {
  lat: number;
  lon: number;
  alt?: number | null;
  accuracy?: number;
}

/** Installs a fake navigator.geolocation that answers with `fix` (or a permission error when null). */
export function mockGeolocation(fix: FakeFix | null) {
  const answer = (ok: PositionCallback, fail?: PositionErrorCallback | null) => {
    if (fix) {
      ok({
        coords: {
          latitude: fix.lat,
          longitude: fix.lon,
          altitude: fix.alt ?? null,
          accuracy: fix.accuracy ?? 8,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        },
        timestamp: Date.now(),
      } as GeolocationPosition);
    } else {
      fail?.({
        code: 1,
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
        message: 'denied',
      });
    }
  };
  const geo = {
    getCurrentPosition: vi.fn((ok: PositionCallback, fail?: PositionErrorCallback | null) => {
      answer(ok, fail);
    }),
    watchPosition: vi.fn((ok: PositionCallback, fail?: PositionErrorCallback | null) => {
      answer(ok, fail);
      return 1;
    }),
    clearWatch: vi.fn(),
  };
  Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true });
  return geo;
}
