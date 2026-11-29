import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations, setLanguage, settle } from './support';

const ROUTES: [string, RegExp][] = [
  ['/plan', /Where are you heading\?/],
  ['/summits', /Is the summit a go\?/],
  ['/summits/olympus-mytikas', /Mytikas/],
  ['/safety', /Herds and wildlife/],
  ['/help', /Get help/],
  ['/saved', /Saved trips/],
  ['/about', /Methodology/],
  ['/data', /Data sources and licences/],
  ['/disclaimer', /Disclaimer/],
];

test.beforeEach(async ({ page }) => {
  await setLanguage(page);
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

test('/briefing without a trip asks for a route (axe clean)', async ({ page }) => {
  await page.goto('/briefing');
  await expect(page.getByText('No trip yet')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Plan a route' })).toHaveAttribute('href', '/plan');
  await expectNoSeriousA11yViolations(page);
});

test('unknown paths show the not-found page', async ({ page }) => {
  await page.goto('/nowhere');
  await expect(page.getByText('Page not found')).toBeVisible();
  await page.getByRole('link', { name: 'Go to Plan' }).click();
  await expect(page).toHaveURL(/\/plan$/);
});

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
  // Every main section is one tap away.
  const nav = page.getByRole('navigation', { name: 'Main navigation' }).filter({ visible: true });
  await nav.getByRole('link', { name: 'Decide' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Is the summit a go?' })).toBeVisible();
  await nav.getByRole('link', { name: 'Help' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Get help' })).toBeVisible();
});

test('language toggle switches the UI to Greek', async ({ page }) => {
  await page.goto('/about');
  await page.getByRole('button', { name: 'ΕΛ' }).click();
  await expect(page.getByRole('button', { name: 'ΕΛ' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { level: 1, name: 'Μεθοδολογία' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'el');
  const nav = page.getByRole('navigation', { name: 'Κύρια πλοήγηση' }).filter({ visible: true });
  await expect(nav.getByRole('link', { name: 'Σχεδιασμός' })).toBeVisible();
});
