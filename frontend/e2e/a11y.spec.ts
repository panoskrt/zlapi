import { expect, test } from '@playwright/test';
import {
  expectNoSeriousA11yViolations,
  gotoScenario,
  isRealBackend,
  type Scenario,
  setLanguage,
  settle,
  tripHash,
} from './support';

const ROUTES = [
  '/plan',
  '/summits',
  '/summits/olympus-mytikas',
  '/briefing',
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
      await setLanguage(page, lang);
      await page.goto(path);
      await expect(page.locator('main')).not.toBeEmpty();
      await settle(page);
      await expectNoSeriousA11yViolations(page);
    });
  }
}

const STATES: [string, Scenario][] = [
  ['/summits/olympus-mytikas', 'stale'],
  ['/summits/olympus-mytikas', 'climatology'],
  ['/summits/olympus-mytikas', 'no_go'],
  ['/summits', 'error'],
  ['/safety?lat=40.08571&lon=22.35861', 'default'],
  ['/safety?lat=40.08571&lon=22.35861', 'error'],
  ['/help', 'night'],
];

for (const [path, scenario] of STATES) {
  test(`axe: ${path} in ${scenario} state`, async ({ page, context }) => {
    test.skip(isRealBackend(), 'MSW scenario');
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 40.08391, longitude: 22.3627 });
    await setLanguage(page);
    await gotoScenario(page, path, scenario);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await settle(page);
    await expectNoSeriousA11yViolations(page);
  });
}

for (const lang of ['el', 'en'] as const) {
  test(`axe: plan with a route and briefing (${lang})`, async ({ page }) => {
    test.skip(isRealBackend(), 'needs an analysable example polyline');
    await setLanguage(page, lang);
    await page.goto(`/plan#${tripHash()}`);
    await expect(page.getByRole('slider').filter({ visible: true })).toBeVisible();
    await settle(page);
    await expectNoSeriousA11yViolations(page);
    await page.goto(`/briefing#${tripHash()}`);
    await expect(page.getByRole('article')).toHaveCount(4);
    await settle(page);
    await expectNoSeriousA11yViolations(page);
  });
}
