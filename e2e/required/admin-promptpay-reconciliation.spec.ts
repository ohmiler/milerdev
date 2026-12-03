import { expect, test, type Page } from '@playwright/test';

import { E2E_FIXTURES } from '../fixtures';
import {
  countActiveCourseEnrollments,
  promoteReconciliationAdmin,
  seedVerifyingPromptPayPayment,
} from './admin-promptpay-reconciliation-fixtures';
import { completeRegistration } from './email-registration-helper';
import { installRequiredE2EProviderMocks } from './provider-mock-adapter.mjs';

async function registerSyntheticAccount(
  page: Page,
  options: { ip: string; name: string; emailPrefix: string },
) {
  await page.context().setExtraHTTPHeaders({ 'x-real-ip': options.ip });
  const id = crypto.randomUUID().replaceAll('-', '');
  const email = `${options.emailPrefix}-${id}@example.test`;
  const password = `Aa1!${id}`;
  await page.goto('/register');
  await completeRegistration(page, { name: options.name, email, password });
  const session = await (await page.request.get('/api/auth/session')).json();
  expect(typeof session?.user?.id).toBe('string');
  return { userId: session.user.id as string, email };
}

test('admin approves verifying PromptPay payment in reconciliation queue and grants learner course access', async ({ page, browser }, testInfo) => {
  test.setTimeout(120_000);
  const baseURL = String(testInfo.project.use.baseURL);
  const learnerNetwork = await installRequiredE2EProviderMocks(page, baseURL);

  const course = E2E_FIXTURES.courses.paid;
  const lesson = E2E_FIXTURES.lessons.paid;
  const lessonPath = `/courses/${course.slug}/learn/${lesson.id}`;

  const learner = await registerSyntheticAccount(page, {
    ip: '192.0.2.150',
    name: 'Reconciliation Learner',
    emailPrefix: 'admin-reconcile-learner',
  });

  // Before reconciliation, the learner cannot open the paid lesson.
  await page.goto(lessonPath);
  await expect(page).toHaveURL(new RegExp(`/courses/${course.slug}(?:\\?|$)`));
  expect(await countActiveCourseEnrollments(learner.userId, course.id)).toBe(0);

  const { paymentId } = await seedVerifyingPromptPayPayment(learner.userId);

  const adminContext = await browser.newContext({ baseURL });
  const adminPage = await adminContext.newPage();
  const adminNetwork = await installRequiredE2EProviderMocks(adminPage, baseURL);

  try {
    const admin = await registerSyntheticAccount(adminPage, {
      ip: '192.0.2.151',
      name: 'Reconciliation Admin',
      emailPrefix: 'admin-reconcile-admin',
    });
    await promoteReconciliationAdmin(admin.userId);

    await adminPage.goto(`/admin/payments?tab=reconciliation&status=verifying&q=${encodeURIComponent(paymentId)}`);

    const paymentRow = adminPage.locator('tbody tr').filter({ hasText: learner.email });
    await expect(paymentRow).toHaveCount(1);
    await paymentRow.getByRole('button', { name: 'อนุมัติ' }).click();

    const dialog = adminPage.getByRole('dialog', { name: 'อนุมัติรายการชำระเงิน' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(paymentId, { exact: true })).toBeVisible();
    await expect(dialog.getByText('ยังไม่ได้ลงทะเบียนเรียนคอร์สนี้', { exact: true })).toBeVisible();

    await dialog.locator('#reconciliation-reason').fill('Verified PromptPay bank transfer amount and timestamp in E2E');
    const approveButton = dialog.getByRole('button', { name: 'ยืนยันการอนุมัติ' });
    await expect(approveButton).toBeEnabled();

    const [approveResponse] = await Promise.all([
      adminPage.waitForResponse(
        (response) => response.url().includes(`/api/admin/reconciliation/${paymentId}/retry`)
          && response.request().method() === 'POST',
      ),
      approveButton.click(),
    ]);
    expect(approveResponse.status()).toBe(200);

    await expect(dialog).not.toBeVisible();
    await expect(adminPage.getByText('ดำเนินการสำเร็จ', { exact: true })).toBeVisible();
    await expect(adminPage.getByText('ไม่พบรายการรอตรวจสอบ', { exact: true })).toBeVisible();

    // Replaying approval on the completed payment must be rejected and keep enrollment idempotent.
    expect(await countActiveCourseEnrollments(learner.userId, course.id)).toBe(1);
    const replayResponse = await adminPage.request.post(`/api/admin/reconciliation/${paymentId}/retry`, {
      data: {
        action: 'approve',
        reason: 'Duplicate approval replay must not create another enrollment',
      },
    });
    expect(replayResponse.status()).toBe(400);
    expect(await countActiveCourseEnrollments(learner.userId, course.id)).toBe(1);
    expect(adminNetwork.blockedRequests).toEqual([]);
  } finally {
    await adminContext.close();
  }

  // The learner can now access the paid course lesson and sees the completed payment record.
  await page.goto(lessonPath);
  await expect(page).toHaveURL((url) => url.pathname === lessonPath && url.search === '');
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: 'บทเรียนคอร์สชำระเงิน E2E' })).toBeVisible();

  await page.goto(`/dashboard/payments/${paymentId}`);
  await expect(page.getByRole('heading', { level: 1, name: 'ชำระแล้ว พร้อมเริ่มเรียน' })).toBeVisible();
  await expect(page.getByRole('main').getByText(paymentId, { exact: true })).toBeVisible();
  expect(learnerNetwork.blockedRequests).toEqual([]);
});
