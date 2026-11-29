import { expect, test } from '@playwright/test';
import {
  examplePolyline,
  expectNoSeriousA11yViolations,
  gotoScenario,
  isRealBackend,
  type Scenario,
  settle,
} from './support';

const ROUTES = [
  '/plan',
  '/summits',
  '/summits/olympus-mytikas',
  '/safety',
  '/help',
  '/saved',
  '/about',
  '/data',
  '/disclaimer',
];

for (const lang of ['el', 'en'] as const) {
  for (const path of ROUTES) {
    test(`axe: ${path} (${lang})`, async ({ page, context }) => {
      await context.grantPermissions(['geolocation']);
      await context.setGeolocation({ latitude: 40.08391, longitude: 22.3627 });
      await page.addInitScript((l) => localStorage.setItem('zlapi.lang', l), lang);
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await settle(page);
      await expectNoSeriousA11yViolations(page);
    });
  }
}

const STATES: [string, Scenario][] = [
  ['/summits/olympus-mytikas', 'stale'],
  ['/summits/olympus-mytikas', 'climatology'],
  ['/summits/olympus-mytikas', 'no_go'],
  ['/safety', 'error'],
];

for (const [path, scenario] of STATES) {
  test(`axe: ${path} in ${scenario} state`, async ({ page }) => {
    test.skip(isRealBackend(), 'MSW scenario');
    await page.addInitScript(() => localStorage.setItem('zlapi.lang', 'en'));
    await gotoScenario(page, path, scenario);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await settle(page);
    await expectNoSeriousA11yViolations(page);
  });
}

test('axe: briefing', async ({ page }) => {
  test.skip(isRealBackend(), 'needs an analysable example polyline');
  await page.addInitScript(() => localStorage.setItem('zlapi.lang', 'en'));
  await page.goto(`/briefing#r=${encodeURIComponent(examplePolyline())}&d=2026-07-02&t=06:30`);
  await expect(page.getByTestId('verdict-banner')).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});
