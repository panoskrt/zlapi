import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations, settle } from './support';

const ROUTES: [string, RegExp][] = [
  ['/plan', /Plan a route/],
  ['/summits', /Decide: summit window/],
  ['/summits/olympus-mytikas', /Mytikas/],
  ['/briefing', /Trip briefing/],
  ['/safety', /Stay safe/],
  ['/help', /Get help/],
  ['/saved', /Saved trips/],
  ['/about', /Methodology/],
  ['/data', /Data sources and licences/],
  ['/disclaimer', /Disclaimer/],
];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('zlapi.lang', 'en'));
});

test('/ redirects to /plan', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/plan$/);
});

for (const [path, heading] of ROUTES) {
  test(`${path} renders and is axe clean`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await settle(page);
    await expectNoSeriousA11yViolations(page);
  });
}

test('tab bar on mobile, header nav on desktop', async ({ page }, info) => {
  await page.goto('/plan');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  if (info.project.name === 'mobile') {
    await expect(page.getByTestId('tab-bar')).toBeVisible();
    await expect(page.getByTestId('header-nav')).toBeHidden();
    const box = await page.getByTestId('tab-bar').boundingBox();
    expect(Math.round(box?.height ?? 0)).toBe(72);
  } else {
    await expect(page.getByTestId('header-nav')).toBeVisible();
    await expect(page.getByTestId('tab-bar')).toBeHidden();
  }
});

test('language toggle switches nav labels to Greek', async ({ page }) => {
  await page.goto('/about');
  await page.getByRole('button', { name: 'ΕΛ' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Μεθοδολογία' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'el');
});
