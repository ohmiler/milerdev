import { expect, test, type Page } from '@playwright/test';

import { E2E_FIXTURES } from '../fixtures';
import { installRequiredE2EProviderMocks } from './provider-mock-adapter.mjs';

const MOBILE_VIEWPORT = { width: 390, height: 844 } as const;

async function expectNoHorizontalOverflow(page: Page, label: string) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(dimensions.scrollWidth, `${label} at ${MOBILE_VIEWPORT.width}px`).toBeLessThanOrEqual(
    dimensions.clientWidth,
  );
}

test('homepage, courses catalog, and course detail have no horizontal overflow at 390px mobile width', async ({ page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL);
  const network = await installRequiredE2EProviderMocks(page, baseURL);

  await page.setViewportSize(MOBILE_VIEWPORT);

  // Homepage
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expectNoHorizontalOverflow(page, 'homepage');

  await page.getByRole('button', { name: 'เปิดเมนูหลัก' }).click();
  const menu = page.getByRole('dialog', { name: 'MilerDev' }).getByRole('navigation', { name: 'ลิงก์หลัก' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('link', { name: 'คอร์สทั้งหมด' })).toBeVisible();
  await expectNoHorizontalOverflow(page, 'homepage with mobile menu open');

  // Courses catalog
  await page.goto('/courses');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText(E2E_FIXTURES.courses.longThai.title).first()).toBeVisible();
  await expectNoHorizontalOverflow(page, 'courses catalog');

  // Course detail (standard paid course and long-Thai responsive stress fixture)
  for (const course of [E2E_FIXTURES.courses.paid, E2E_FIXTURES.courses.longThai]) {
    await page.goto(`/courses/${course.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: course.title })).toBeVisible();
    await expectNoHorizontalOverflow(page, `course detail /courses/${course.slug}`);
  }

  expect(network.blockedRequests).toEqual([]);
});
