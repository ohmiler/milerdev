import { expect, test } from '@playwright/test';

import { E2E_FIXTURES } from '../fixtures';

test('home free-lesson call to action opens a free preview lesson for a visitor', async ({ page }) => {
  await page.goto('/');
  const cta = page.locator('[data-home-section=hero]').getByRole('link', { name: 'ดูบทเรียนแรกฟรี' });
  // Which published course comes first depends on what else the run has created, so the test reads it.
  const href = await cta.getAttribute('href');
  expect(href).toMatch(/^\/courses\/[^/?]+\/learn\/[^/?]+$/);

  await cta.click();

  // A locked lesson would send the visitor back to the course page with ?access=denied.
  await expect(page).toHaveURL((url) => url.pathname === href && url.search === '');
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
});

test('catalog free-preview filter lists only courses with a free preview and can be removed', async ({ page }) => {
  await page.goto('/courses?preview=free');

  await expect(page.getByRole('link', { name: /ลบตัวกรอง มีบทเรียนทดลองฟรี/ })).toBeVisible();
  await expect(page.getByText(E2E_FIXTURES.courses.free.title).first()).toBeVisible();
  await expect(page.getByText(E2E_FIXTURES.courses.paid.title)).toHaveCount(0);

  await page.getByRole('link', { name: /ลบตัวกรอง มีบทเรียนทดลองฟรี/ }).click();
  await expect(page).toHaveURL(/\/courses$/);
  await expect(page.getByText(E2E_FIXTURES.courses.paid.title).first()).toBeVisible();
});
