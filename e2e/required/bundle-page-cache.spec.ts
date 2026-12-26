import { expect, test, type Page } from '@playwright/test';
import { and, eq, like } from 'drizzle-orm';

import { getAffectedRows } from '../../src/lib/db/compat';
import { enrollments, users } from '../../src/lib/db/schema';
import { E2E_FIXTURES } from '../fixtures';
import { openE2ESqliteDb } from './e2e-db';
import { completeRegistration } from './email-registration-helper';
import { installRequiredE2EProviderMocks } from './provider-mock-adapter.mjs';

const { bundle, courses } = E2E_FIXTURES;
const path = `/bundles/${bundle.slug}`;

/** Gives this test's own account the admin role and one of the bundle's courses, on the isolated E2E database only. */
async function promoteWithOneCourse(userId: string) {
  const { db, close } = openE2ESqliteDb();
  try {
    const result = await db.update(users).set({ role: 'admin' })
      .where(and(eq(users.id, userId), like(users.email, 'bundle-cache-%@example.test')));
    if (getAffectedRows(result) !== 1) throw new Error('The bundle admin must be its own synthetic account');
    await db.insert(enrollments).values({ id: `e2e-${crypto.randomUUID()}`.slice(0, 36), userId, courseId: courses.paid.id });
  } finally {
    close();
  }
}

async function setPriceAsAdmin(page: Page, price: string) {
  const status = await page.evaluate(async ({ id, body }) => (await fetch(`/api/admin/bundles/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })).status, {
    id: bundle.id,
    body: { title: bundle.title, price, status: 'published', courseIds: [courses.paid.id, courses.free.id] },
  });
  expect(status).toBe(200);
}

// ADR 0029: the bundle page is the same stored page for everyone, so a price change and what a member owns
// have to reach it in other ways.
test('stored bundle page shows a new price at once and still knows what a member owns', async ({ page, browser }, testInfo) => {
  test.setTimeout(90_000);
  const baseURL = String(testInfo.project.use.baseURL);
  const visitorContext = await browser.newContext({ baseURL });
  const visitor = await visitorContext.newPage();
  await installRequiredE2EProviderMocks(visitor, baseURL);
  const panel = visitor.getByRole('complementary', { name: 'สรุปและการลงทะเบียนชุดคอร์ส' });

  await visitor.goto(path);
  await expect(panel.getByRole('button', { name: 'ซื้อชุดคอร์ส ฿1,790' })).toBeVisible();
  await expect.poll(async () => (await visitor.request.get(path)).headers()['x-nextjs-cache']).toBe('HIT');

  await installRequiredE2EProviderMocks(page, baseURL);
  await page.context().setExtraHTTPHeaders({ 'x-real-ip': '192.0.2.160' });
  const id = crypto.randomUUID().replaceAll('-', '');
  await page.goto('/register');
  await completeRegistration(page, { name: 'Bundle Admin', email: `bundle-cache-${id}@example.test`, password: `Aa1!${id}` });
  const session = await (await page.request.get('/api/auth/session')).json() as { user: { id: string } };
  await promoteWithOneCourse(session.user.id);

  await page.goto(path);
  await expect(page.getByText('มีบางคอร์สอยู่ในบัญชีแล้ว')).toBeVisible();
  await expect(page.getByText('มีสิทธิ์เรียนแล้ว', { exact: true })).toHaveCount(1);

  try {
    await setPriceAsAdmin(page, '1690.00');
    await visitor.reload();
    await expect(panel.getByRole('button', { name: 'ซื้อชุดคอร์ส ฿1,690' })).toBeVisible();
    // Nothing of the member is in the page everyone gets.
    await expect(visitor.getByText('มีสิทธิ์เรียนแล้ว', { exact: true })).toHaveCount(0);
  } finally {
    await setPriceAsAdmin(page, bundle.price);
    await visitorContext.close();
  }
});
