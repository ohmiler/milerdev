import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MySqlDialect } from 'drizzle-orm/mysql-core';
import { loadPaymentRecord, loadPaymentRecords } from '@/lib/commerce/payment-records';
import { loadPromptPayPresentation } from '@/lib/commerce/promptpay-presentation';

const mocks = vi.hoisted(() => ({ select: vi.fn(), exact: vi.fn(), paymentWhere: vi.fn(), accessWhere: vi.fn() }));
vi.mock('@/lib/db', () => ({ db: { select: mocks.select, query: { payments: { findFirst: mocks.exact } } } }));
const attempt = { id: 'attempt-1', userId: 'member-1', courseId: 'course-1', bundleId: null, itemTitle: 'ชื่อเดิม', amount: '990.25', currency: 'THB', method: 'promptpay', status: 'pending', createdAt: new Date(), courseSlug: 'thai', bundleSlug: null };
function setup(
  rows = [attempt],
  owned: { courseId: string; revokedAt?: Date | null }[] = [],
  included: { bundleId: string; courseId: string }[] = [],
  grants: { paymentId: string; courseId: string }[] = [],
) {
  const query = { leftJoin: () => query, where: mocks.paymentWhere, orderBy: async () => rows };
  mocks.paymentWhere.mockReturnValue(query);
  mocks.accessWhere.mockResolvedValue(owned);
  const hasBundles = rows.some((row) => row.bundleId !== null);
  const hasGrantLookup = rows.some((row) => row.bundleId !== null || row.courseId === null);
  mocks.select
    .mockReturnValueOnce({ from: () => query })
    .mockReturnValueOnce({ from: () => ({ where: mocks.accessWhere }) });
  if (hasBundles) {
    mocks.select.mockReturnValueOnce({ from: () => ({ where: async () => included }) });
  }
  if (hasGrantLookup) {
    mocks.select.mockReturnValueOnce({ from: () => ({ where: async () => grants }) });
  }
}
beforeEach(() => { vi.resetAllMocks(); mocks.exact.mockResolvedValue({ id: 'attempt-1' }); });

describe('owner-scoped payment recovery records', () => {
  it('checks exact owner before reading related records and returns immutable item and amount', async () => {
    setup();
    const result = await loadPaymentRecord('member-1', 'attempt-1');
    const dialect = new MySqlDialect();
    expect(dialect.sqlToQuery(mocks.exact.mock.calls[0][0].where).params).toEqual(['attempt-1', 'member-1']);
    expect(dialect.sqlToQuery(mocks.paymentWhere.mock.calls[0][0]).params).toEqual(['member-1']);
    expect(dialect.sqlToQuery(mocks.accessWhere.mock.calls[0][0]).params).toEqual(['member-1']);
    expect(result).toMatchObject({ id: 'attempt-1', canSubmitSlip: true, presentation: { target: { title: 'ชื่อเดิม' }, quote: { amountDue: '990.25' }, recovery: { kind: 'resume' } } });
  });
  it('reveals no facts for a foreign or missing exact attempt', async () => {
    mocks.exact.mockResolvedValue(undefined);
    expect(await loadPaymentRecord('other', 'attempt-1')).toBeNull();
    expect(mocks.select).not.toHaveBeenCalled();
  });
  it.each(['verifying', 'completed', 'failed', 'refunded'])('does not offer another slip for %s', async (status) => {
    setup([{ ...attempt, status }]);
    const [record] = await loadPaymentRecords('member-1');
    expect(record.canSubmitSlip).toBe(false);
    if (status === 'completed') expect(record.presentation.payment.state).toBe('completed-access-pending');
  });
  it('lets a buyer whose slip passed send it again for access, without asking for another transfer', async () => {
    const passed = { ...attempt, status: 'verifying', promptpayTransRef: 'ref-1', createdAt: new Date(Date.now() - 48 * 60 * 60 * 1000) };
    setup([passed]);
    const [record] = await loadPaymentRecords('member-1');
    expect(record).toMatchObject({ canSubmitSlip: true, presentation: { recovery: { kind: 'resume' }, payment: { state: 'verifying', preventDuplicatePayment: true } } });
    expect(record.presentation.payment.description).toMatch(/แนบสลิปเดิม.*อย่าโอนซ้ำ/);

    setup([passed, { ...attempt, id: 'other', status: 'completed' }]);
    expect((await loadPaymentRecords('member-1'))[0].canSubmitSlip).toBe(false);
  });
  it('keeps taking the slip of an attempt whose 30 minutes ran out', async () => {
    setup([{ ...attempt, createdAt: new Date(Date.now() - 45 * 60 * 1000) }]);
    const [record] = await loadPaymentRecords('member-1');
    expect(record).toMatchObject({
      canSubmitSlip: true,
      presentation: { recovery: { kind: 'resume' }, payment: { label: 'รายการหมดเวลา', preventDuplicatePayment: true } },
    });
    expect(record.presentation.payment.description).toContain('แนบสลิป');
  });
  it('never resumes an attempt too old for a slip or offers a duplicate payment', async () => {
    setup([{ ...attempt, createdAt: new Date('2000-01-01') }]);
    expect((await loadPaymentRecords('member-1'))[0]).toMatchObject({ canSubmitSlip: false, presentation: { recovery: { kind: 'contact' }, payment: { preventDuplicatePayment: true } } });
  });
  it.each(['promptpay', 'stripe'])('still takes the slip of a paid attempt after the buyer opened a newer %s one', async (method) => {
    setup([{ ...attempt, id: 'new', method }, { ...attempt, createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000) }, { ...attempt, id: 'failed', status: 'failed' }]);
    const [, paid, failed] = await loadPaymentRecords('member-1');
    expect(paid).toMatchObject({ canSubmitSlip: true, presentation: { recovery: { kind: 'resume' }, payment: { label: 'มีรายการใหม่กว่า', preventDuplicatePayment: true } } });
    expect(paid.presentation.payment.description).toMatch(/อย่าชำระซ้ำ.*แนบสลิป/);
    expect(failed.presentation.recovery.kind).toBe('contact');
  });
  it.each(['verifying', 'completed'])('does not tell the buyer to attach a slip to an attempt replaced by a %s one', async (status) => {
    setup([{ ...attempt, id: 'new', status }, attempt]);
    const [, older] = await loadPaymentRecords('member-1');
    expect(older.canSubmitSlip).toBe(false);
    expect(older.presentation.payment).toMatchObject({ state: 'pending', label: 'มีรายการอื่นอยู่แล้ว', preventDuplicatePayment: true });
    expect(older.presentation.payment.description).toContain('อย่าชำระซ้ำ');
    expect(older.presentation.payment.description).not.toContain('แนบสลิป');
    expect(older.presentation.recovery.kind).toBe('contact');
  });
  it('keeps completed Bundle payment distinct from partial or empty access', async () => {
    setup([{ ...attempt, courseId: null, bundleId: 'bundle-1', status: 'completed' } as unknown as typeof attempt], [{ courseId: 'course-1' }], [{ bundleId: 'bundle-1', courseId: 'course-1' }, { bundleId: 'bundle-1', courseId: 'course-2' }]);
    expect((await loadPaymentRecords('member-1'))[0].presentation).toMatchObject({ payment: { state: 'completed-access-pending' }, access: { state: 'partial', enrolledCount: 1, totalCount: 2 } });
    setup([{ ...attempt, courseId: null, bundleId: 'empty', status: 'completed' } as unknown as typeof attempt]);
    expect((await loadPaymentRecords('member-1'))[0].presentation.payment.state).toBe('completed-access-pending');
  });
  it('uses payment_course_grants for completed bundle receipts even when bundle_courses later changed', async () => {
    setup(
      [{ ...attempt, courseId: null, bundleId: 'bundle-1', status: 'completed' } as unknown as typeof attempt],
      [{ courseId: 'course-1' }, { courseId: 'course-2' }],
      [{ bundleId: 'bundle-1', courseId: 'course-1' }, { bundleId: 'bundle-1', courseId: 'course-3' }],
      [{ paymentId: 'attempt-1', courseId: 'course-1' }, { paymentId: 'attempt-1', courseId: 'course-2' }],
    );
    expect((await loadPaymentRecords('member-1'))[0].presentation).toMatchObject({
      target: { type: 'bundle', id: 'bundle-1' },
      payment: { state: 'completed-ready' },
      access: { state: 'ready', enrolledCount: 2, totalCount: 2 },
    });
  });
  it('classifies a historical deleted-bundle receipt with recorded grants as bundle instead of broken course', async () => {
    setup(
      [{ ...attempt, courseId: null, bundleId: null, bundleSlug: null, status: 'completed' } as unknown as typeof attempt],
      [{ courseId: 'course-1' }, { courseId: 'course-2' }],
      [],
      [{ paymentId: 'attempt-1', courseId: 'course-1' }, { paymentId: 'attempt-1', courseId: 'course-2' }],
    );
    expect((await loadPaymentRecords('member-1'))[0].presentation).toMatchObject({
      target: { type: 'bundle', href: '/dashboard/payments' },
      payment: { state: 'completed-ready' },
      access: { state: 'ready', enrolledCount: 2, totalCount: 2 },
    });
  });
  it('hides transfer resumption for a product whose access is already ready', async () => {
    setup([attempt], [{ courseId: 'course-1' }]);
    expect((await loadPaymentRecords('member-1'))[0].canSubmitSlip).toBe(false);
  });
  it('treats pending Stripe as uncertain and avoids prompting another payment', async () => {
    setup([{ ...attempt, method: 'stripe' }]);
    expect((await loadPaymentRecords('member-1'))[0].presentation).toMatchObject({ payment: { preventDuplicatePayment: true }, recovery: { kind: 'contact' } });
  });
  it('filters a non-PromptPay record out of the slip status endpoint', async () => {
    setup([{ ...attempt, method: 'stripe' }]);
    expect(await loadPromptPayPresentation('member-1', 'attempt-1')).toBeNull();
  });
});
