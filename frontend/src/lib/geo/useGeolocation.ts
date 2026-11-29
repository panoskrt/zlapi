import { useCallback, useEffect, useRef, useState } from 'react';

export interface DevicePosition {
  lat: number;
  lon: number;
  /** Metres above the WGS84 ellipsoid, when the device reports it. */
  alt: number | null;
  accuracyM: number;
  timestamp: number;
}

export type GeoStatus = 'idle' | 'pending' | 'ok' | 'denied' | 'unavailable';

export interface GeoState {
  status: GeoStatus;
  position: DevicePosition | null;
  request: () => void;
}

function toPosition(p: GeolocationPosition): DevicePosition {
  return {
    lat: p.coords.latitude,
    lon: p.coords.longitude,
    alt: p.coords.altitude ?? null,
    accuracyM: p.coords.accuracy,
    timestamp: p.timestamp,
  };
}

const supported = () => typeof navigator !== 'undefined' && 'geolocation' in navigator;

/** Device geolocation; `watch` keeps it updated (used on /help). Works offline (GPS). */
export function useGeolocation({ watch = false, auto = false } = {}): GeoState {
  const [status, setStatus] = useState<GeoStatus>(() =>
    auto ? (supported() ? 'pending' : 'unavailable') : 'idle',
  );
  const [position, setPosition] = useState<DevicePosition | null>(null);
  const watchId = useRef<number | null>(null);

  /** Starts a fix; state only changes in the geolocation callbacks. */
  const start = useCallback(() => {
    if (!supported()) return;
    const ok = (p: GeolocationPosition) => {
      setPosition(toPosition(p));
      setStatus('ok');
    };
    const fail = (e: GeolocationPositionError) => {
      setStatus(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable');
    };
    const opts: PositionOptions = { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 };
    if (watch) {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
      watchId.current = navigator.geolocation.watchPosition(ok, fail, opts);
    } else {
      navigator.geolocation.getCurrentPosition(ok, fail, opts);
    }
  }, [watch]);

  const request = useCallback(() => {
    if (!supported()) {
      setStatus('unavailable');
      return;
    }
    setStatus('pending');
    start();
  }, [start]);

  useEffect(() => {
    if (auto) start();
    return () => {
      if (watchId.current !== null && supported())
        navigator.geolocation.clearWatch(watchId.current);
    };
  }, [auto, start]);

  return { status, position, request };
}
