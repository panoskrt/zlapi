/**
 * MSW scenarios, selected with `?scenario=<name>` in the browser (kept for the session) or
 * `setScenario()` in tests. They exercise every UI state from the canonical contract examples.
 */
export const SCENARIOS = [
  'default',
  'stale',
  'climatology',
  'no_go',
  'caution',
  'fire_degraded',
  'night',
  'error',
  'out_of_area',
  'too_large',
] as const;
export type Scenario = (typeof SCENARIOS)[number];

let current: Scenario = 'default';

export function isScenario(v: unknown): v is Scenario {
  return typeof v === 'string' && (SCENARIOS as readonly string[]).includes(v);
}

export function setScenario(s: Scenario): void {
  current = s;
}

export function getScenario(): Scenario {
  return current;
}
