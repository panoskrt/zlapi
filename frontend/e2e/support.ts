import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/** True when running against a real BFF (make e2e-real); MSW scenario switching is unavailable. */
export function isRealBackend(): boolean {
  return Boolean(process.env.E2E_BASE_URL);
}

/** Origin serving a production build with the PWA service worker (offline spec). */
export function pwaBaseUrl(): string {
  return process.env.E2E_BASE_URL ?? 'http://localhost:4173';
}

export type Scenario =
  | 'default'
  | 'stale'
  | 'climatology'
  | 'no_go'
  | 'caution'
  | 'fire_degraded'
  | 'night'
  | 'error'
  | 'out_of_area'
  | 'too_large';

/** Opens a path with an MSW scenario (kept for the browser session). */
export async function gotoScenario(page: Page, path: string, scenario: Scenario): Promise<void> {
  const [pathname, hash] = path.split('#');
  const sep = (pathname ?? '').includes('?') ? '&' : '?';
  await page.goto(`${pathname ?? ''}${sep}scenario=${scenario}${hash ? `#${hash}` : ''}`);
}

/** axe: zero serious/critical violations (PLAN §5.4). */
export async function expectNoSeriousA11yViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  expect(
    serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
}

export function example(name: string): unknown {
  return JSON.parse(
    readFileSync(new URL(`../../contracts/examples/${name}.json`, import.meta.url), 'utf8'),
  ) as unknown;
}

export function examplePolyline(): string {
  return (example('analyzeRoute.ok') as { polyline: string }).polyline;
}

export const GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="e2e" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>Prionia – Mytikas</name><trkseg>
    <trkpt lat="40.08391" lon="22.42000"/>
    <trkpt lat="40.08400" lon="22.41000"/>
    <trkpt lat="40.08500" lon="22.39000"/>
    <trkpt lat="40.08571" lon="22.35861"/>
  </trkseg></trk>
</gpx>`;

export function todayInAthens(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Athens',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** Waits for loaders to finish (map pages never reach "networkidle" while tiles retry). */
export async function settle(page: Page): Promise<void> {
  await expect(page.getByRole('status').filter({ hasText: /…/ })).toHaveCount(0);
  await page.waitForTimeout(300);
}

/** A date `days` after today in Europe/Athens (shared links ignore past dates). */
export function dateInAthens(days: number): string {
  const [y, m, d] = todayInAthens().split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + days, 12));
  return dt.toISOString().slice(0, 10);
}

/** The shareable trip fragment for the example route. */
export function tripHash(days = 1, time = '06:30'): string {
  return `r=${encodeURIComponent(examplePolyline())}&d=${dateInAthens(days)}&t=${time}`;
}

/** Sets the UI language before the app boots. */
export async function setLanguage(page: Page, lang: 'el' | 'en' = 'en'): Promise<void> {
  await page.addInitScript((l) => localStorage.setItem('zlapi.lang', l), lang);
}
