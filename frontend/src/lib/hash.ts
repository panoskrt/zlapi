/** URL-fragment state (PLAN §9 /plan, T-503): `#r=<polyline>&d=<date>&t=<HH:mm>`. */
export interface HashState {
  r?: string | undefined;
  d?: string | undefined;
  t?: string | undefined;
  s?: string | undefined;
}

export function parseHash(hash: string): HashState {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const get = (k: string) => {
    const v = params.get(k);
    return v && v.length > 0 ? v : undefined;
  };
  return { r: get('r'), d: get('d'), t: get('t'), s: get('s') };
}

export function buildHash(state: HashState): string {
  const parts: string[] = [];
  for (const key of ['r', 'd', 't', 's'] as const) {
    const v = state[key];
    if (v) parts.push(`${key}=${encodeURIComponent(v)}`);
  }
  return parts.length > 0 ? `#${parts.join('&')}` : '';
}

export function isDate(v: string | undefined): v is string {
  return v !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

export function isTime(v: string | undefined): v is string {
  return v !== undefined && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}
