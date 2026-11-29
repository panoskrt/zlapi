import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations, gotoScenario, isRealBackend, setLanguage } from './support';

const PLACE = '/safety?lat=40.08571&lon=22.35861&alt=2900';

test.beforeEach(async ({ page }) => {
  await setLanguage(page);
});

test('herd card, species and the 5 km generalization note', async ({ page }) => {
  await page.goto(PLACE);
  await expect(page.getByText('The summit you were looking at')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Flocks and sheepdogs' })).toBeVisible();
  await expect(page.getByText(/grid cells, never exact locations/)).toBeVisible();
  if (!isRealBackend()) {
    await expect(page.getByText('Cell E76N887 · 5 km')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Brown bear' })).toBeVisible();
    await expect(page.getByText('Moderate risk')).toBeVisible();
  }
  await page.getByLabel('Month').selectOption({ label: 'January' });
  await expect(page.getByLabel('Month')).toHaveValue('1');
  await expectNoSeriousA11yViolations(page);
});

test('uses the device location', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 40.1, longitude: 22.3 });
  await page.goto('/safety');
  await expect(page.getByText('Choose a place')).toBeVisible();
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByText('Your current location')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Flocks and sheepdogs' })).toBeVisible();
});

test('a tap on the map chooses the place', async ({ page }) => {
  await page.goto('/safety');
  await expect(page.getByText('Choose a place')).toBeVisible();
  const map = page.getByRole('region', { name: 'Map; tap to choose a place' });
  test.skip((await map.count()) === 0, 'no WebGL in this browser');
  const box = await map.boundingBox();
  if (!box) throw new Error('map has no box');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByText('The point you tapped on the map')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Flocks and sheepdogs' })).toBeVisible();
});

test('error state', async ({ page }) => {
  test.skip(isRealBackend(), 'MSW scenario');
  await gotoScenario(page, PLACE, 'error');
  await expect(page.getByRole('alert')).toHaveCount(2);
});
