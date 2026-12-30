import { randomBytes } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { auditLogs, courses, enrollments, payments, users } from '@/lib/db/schema';

/**
 * A buyer who has paid must never end up locked out because one step of the slip check failed, and the owner
 * must be able to see which payment a refused slip belongs to. Runs the real handler on a real database, with
 * only SlipOK, the session, the rate limiter and email replaced.
 */

const mocks = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/auth/rate-limit', () => ({
    consumeAuthRateLimit: vi.fn(async () => ({ success: true, remaining: 9, resetTime: Date.now() + 60_000 })),
    authRateLimitUnavailableResponse: () => new Response(null, { status: 503 }),
}));
vi.mock('@/lib/notifications/email', () => ({
    sendEnrollmentEmail: vi.fn(async () => undefined),
    sendPaymentConfirmation: vi.fn(async () => undefined),
}));

let db: typeof import('@/lib/db').db;
let verifySlip: typeof import('@/app/api/slip/verify/route').POST;
let listQueue: typeof import('@/app/api/admin/reconciliation/route').GET;
let loadPaymentRecord: typeof import('@/lib/commerce/payment-records').loadPaymentRecord;
let sendPaymentConfirmation: typeof import('@/lib/notifications/email').sendPaymentConfirmation;

const suffix = randomBytes(6).toString('hex');
const created = { users: [] as string[], courses: [] as string[], payments: [] as string[] };
let counter = 0;
const id = (kind: string) => `ps-${suffix}-${kind}-${counter++}`;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

async function seedAttempt(over: Partial<typeof payments.$inferInsert> = {}) {
    const userId = id('u');
    const courseId = id('c');
    const paymentId = id('p');
    await db.insert(users).values({ id: userId, email: `${userId}@example.test`, name: 'Buyer' });
    created.users.push(userId);
    await db.insert(courses).values({ id: courseId, title: 'Course', slug: `course-${courseId}`, price: '100.00', status: 'published' });
    created.courses.push(courseId);
    await db.insert(payments).values({
        id: paymentId, userId, courseId, amount: '100.00', currency: 'THB', method: 'promptpay', status: 'pending',
        createdAt: new Date(Date.now() - 5_000), ...over,
    });
    created.payments.push(paymentId);
    signIn(userId);
    return { paymentId, userId, courseId };
}

function signIn(userId: string) {
    mocks.auth.mockResolvedValue({ user: { id: userId, email: `${userId}@example.test`, name: 'Buyer', role: 'student' } });
}

function sendSlip(paymentId: string) {
    const form = new FormData();
    form.append('slip', new File([PNG], 'slip.png', { type: 'image/png' }));
    form.append('paymentId', paymentId);
    return verifySlip(new Request('http://localhost/api/slip/verify', { method: 'POST', body: form }));
}

const passed = (transRef: unknown) => ({
    success: true,
    data: { amount: 100, transRef, transTimestamp: new Date(Date.now() - 60_000).toISOString() },
});

/** SlipOK answers in order; one more call than answers fails the test. */
function slipOk(...answers: unknown[]) {
    const spy = vi.spyOn(globalThis, 'fetch');
    for (const answer of answers) {
        spy.mockImplementationOnce(async () => {
            if (answer instanceof Error) throw answer;
            return new Response(JSON.stringify(answer));
        });
    }
    spy.mockImplementation(async () => { throw new Error('SlipOK was called more often than expected'); });
    return spy;
}

/** Makes the next `times` writes that grant access fail before they reach the database. */
function failGrants(times: number) {
    const spy = vi.spyOn(db, 'batch');
    for (let i = 0; i < times; i++) spy.mockImplementationOnce(async () => { throw new Error('D1_ERROR: Network connection lost.'); });
}

const paymentRow = async (paymentId: string) => (await db.select().from(payments).where(eq(payments.id, paymentId)))[0];
const accessOf = (userId: string) => db.select().from(enrollments).where(eq(enrollments.userId, userId));
const refusalsOf = async (paymentId: string) => (await db.select().from(auditLogs)
    .where(and(eq(auditLogs.entityType, 'payment'), eq(auditLogs.entityId, paymentId)))
    .orderBy(asc(auditLogs.createdAt)));

async function queueRow(status: string, paymentId: string) {
    mocks.auth.mockResolvedValue({ user: { id: 'admin', role: 'admin' }, expires: '2099-01-01T00:00:00.000Z' });
    const response = await listQueue(new Request(`http://localhost/api/admin/reconciliation?status=${status}&q=${paymentId}`));
    expect(response.status).toBe(200);
    const body = await response.json();
    return { row: body.payments.find((payment: { id: string }) => payment.id === paymentId), summary: body.summary };
}

beforeAll(async () => {
    const { assertIsolatedIntegrationDb } = await import('./db-guard');
    assertIsolatedIntegrationDb();
    ({ db } = await import('@/lib/db'));
    ({ POST: verifySlip } = await import('@/app/api/slip/verify/route'));
    ({ GET: listQueue } = await import('@/app/api/admin/reconciliation/route'));
    ({ loadPaymentRecord } = await import('@/lib/commerce/payment-records'));
    ({ sendPaymentConfirmation } = await import('@/lib/notifications/email'));
    await db.run(sql`SELECT 1`);
});

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
    if (!db) return;
    // Only rows created here are removed; shared tables are never truncated.
    if (created.payments.length) await db.delete(auditLogs).where(inArray(auditLogs.entityId, created.payments));
    if (created.users.length) await db.delete(enrollments).where(inArray(enrollments.userId, created.users));
    if (created.payments.length) await db.delete(payments).where(inArray(payments.id, created.payments));
    if (created.courses.length) await db.delete(courses).where(inArray(courses.id, created.courses));
    if (created.users.length) await db.delete(users).where(inArray(users.id, created.users));
});

describe('a slip that passed while the database was failing', () => {
    it('gives access in the same request when the write fails once', async () => {
        const a = await seedAttempt();
        const provider = slipOk(passed(`ref-${a.paymentId}`));
        failGrants(1);

        const response = await sendSlip(a.paymentId);

        expect(response.status).toBe(200);
        expect(await paymentRow(a.paymentId)).toMatchObject({ status: 'completed', promptpayTransRef: `ref-${a.paymentId}` });
        expect(await accessOf(a.userId)).toHaveLength(1);
        expect(provider).toHaveBeenCalledTimes(1);
        expect(sendPaymentConfirmation).toHaveBeenCalledTimes(1);
    });

    it('keeps the bank reference when the write keeps failing, and the buyer finishes without a second SlipOK check', async () => {
        const a = await seedAttempt();
        const provider = slipOk(passed(`ref-${a.paymentId}`));
        failGrants(2);

        expect((await sendSlip(a.paymentId)).status).toBe(500);
        expect(await paymentRow(a.paymentId)).toMatchObject({ status: 'verifying', promptpayTransRef: `ref-${a.paymentId}` });
        expect(await accessOf(a.userId)).toHaveLength(0);

        // The buyer's page offers to send the slip again and says not to transfer again.
        const record = await loadPaymentRecord(a.userId, a.paymentId);
        expect(record?.canSubmitSlip).toBe(true);
        expect(record?.presentation.payment.description).toContain('อย่าโอนซ้ำ');
        expect((await queueRow('verifying', a.paymentId)).row.lastSlipRefusal.reason).toBe('grant_failed');

        signIn(a.userId);
        expect((await sendSlip(a.paymentId)).status).toBe(200);
        expect((await paymentRow(a.paymentId)).status).toBe('completed');
        expect(await accessOf(a.userId)).toHaveLength(1);
        expect(provider).toHaveBeenCalledTimes(1);
    });

    it('lets nobody but the buyer finish a payment whose slip passed', async () => {
        const a = await seedAttempt({ status: 'verifying', promptpayTransRef: `ref-${suffix}-owner` });
        await seedAttempt(); // signs in as someone else
        const provider = slipOk();

        expect((await sendSlip(a.paymentId)).status).toBe(404);
        expect((await paymentRow(a.paymentId)).status).toBe('verifying');
        expect(await accessOf(a.userId)).toHaveLength(0);
        expect(await refusalsOf(a.paymentId)).toHaveLength(0);
        expect(provider).not.toHaveBeenCalled();
    });

    it('does not reopen a payment that is locked without a passed slip', async () => {
        const a = await seedAttempt({ status: 'verifying' });
        const provider = slipOk();

        expect((await sendSlip(a.paymentId)).status).toBe(409);
        expect((await loadPaymentRecord(a.userId, a.paymentId))?.canSubmitSlip).toBe(false);
        expect((await paymentRow(a.paymentId)).status).toBe('verifying');
        expect(provider).not.toHaveBeenCalled();
    });

    it('does not finish a payment the owner rejected', async () => {
        const a = await seedAttempt({ status: 'failed', promptpayTransRef: `ref-${suffix}-rejected` });
        slipOk();

        expect((await sendSlip(a.paymentId)).status).toBe(409);
        expect((await paymentRow(a.paymentId)).status).toBe('failed');
        expect(await accessOf(a.userId)).toHaveLength(0);
    });
});

describe('a slip that was refused', () => {
    it.each([
        ['null', null, 503],
        ['a list', [], 503],
        ['a reference that is not text', passed(12345), 400],
        ['a reference too long to store', passed('x'.repeat(256)), 400],
    ])('gives the payment back when SlipOK answers with %s', async (_name, answer, status) => {
        const a = await seedAttempt();
        slipOk(answer);

        expect((await sendSlip(a.paymentId)).status).toBe(status);
        expect(await paymentRow(a.paymentId)).toMatchObject({ status: 'pending', promptpayTransRef: null });
        expect(await accessOf(a.userId)).toHaveLength(0);
    });

    it('gives the payment back even when the first try at that fails', async () => {
        const a = await seedAttempt();
        vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async () => {
            // The claim is already written by now, so the next payment update is the release.
            const realUpdate = db.update.bind(db);
            vi.spyOn(db, 'update').mockImplementationOnce(() => { throw new Error('D1_ERROR: Network connection lost.'); })
                .mockImplementation(realUpdate);
            return new Response(JSON.stringify({ success: false, code: 1007 }));
        });

        expect((await sendSlip(a.paymentId)).status).toBe(400);
        expect((await paymentRow(a.paymentId)).status).toBe('pending');
    });

    it('shows the owner the payment, the latest reason and the time after a lost answer', async () => {
        const a = await seedAttempt();
        // SlipOK took the slip but its answer was lost, so the second try is refused as already used.
        slipOk(new TypeError('fetch failed'), { success: false, code: 1012, message: 'raw provider text' });

        expect((await sendSlip(a.paymentId)).status).toBe(503);
        await new Promise((resolve) => setTimeout(resolve, 5));
        expect((await sendSlip(a.paymentId)).status).toBe(400);

        const { row, summary } = await queueRow('slip_refused', a.paymentId);
        expect(row).toMatchObject({ status: 'pending', lastSlipRefusal: { reason: 'slipok_1012' } });
        expect(Date.now() - new Date(row.lastSlipRefusal.at).getTime()).toBeLessThan(60_000);
        expect(summary.slipRefused).toBeGreaterThanOrEqual(1);

        const rows = await refusalsOf(a.paymentId);
        expect(rows.map((entry) => entry.newValue)).toEqual([
            'slip refused; reason: slipok_unreachable',
            'slip refused; reason: slipok_1012',
        ]);
        // A label only: nothing from the slip, the provider or the buyer's device.
        expect(rows.every((entry) => entry.userId === a.userId && entry.ipAddress === null && entry.userAgent === null)).toBe(true);
    });

    it('leaves payments nobody sent a slip for out of that list', async () => {
        const a = await seedAttempt();

        expect((await queueRow('slip_refused', a.paymentId)).row).toBeUndefined();
        expect((await queueRow('pending', a.paymentId)).row).toMatchObject({ id: a.paymentId, lastSlipRefusal: null });
    });

    it('records a timeout and a slip sent to an attempt more than a day old', async () => {
        const slow = await seedAttempt();
        slipOk(new DOMException('aborted', 'AbortError'));
        expect((await sendSlip(slow.paymentId)).status).toBe(503);
        expect((await queueRow('verifying', slow.paymentId)).row.lastSlipRefusal.reason).toBe('slipok_timeout');

        const old = await seedAttempt({ createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) });
        expect((await sendSlip(old.paymentId)).status).toBe(410);
        expect((await queueRow('slip_refused', old.paymentId)).row.lastSlipRefusal.reason).toBe('payment_intent_expired');
    });

    it('gives back and records a payment whose slip already paid for another one', async () => {
        const first = await seedAttempt();
        slipOk(passed(`ref-${suffix}-twice`), passed(`ref-${suffix}-twice`));
        expect((await sendSlip(first.paymentId)).status).toBe(200);

        const second = await seedAttempt();
        expect((await sendSlip(second.paymentId)).status).toBe(400);
        expect(await paymentRow(second.paymentId)).toMatchObject({ status: 'pending', promptpayTransRef: null });
        expect(await accessOf(second.userId)).toHaveLength(0);
        expect((await queueRow('slip_refused', second.paymentId)).row.lastSlipRefusal.reason).toBe('duplicate_reference');
    });

    it('answers the buyer as usual when the reason cannot be saved', async () => {
        const a = await seedAttempt();
        slipOk({ success: false, code: 1013 });
        const realInsert = db.insert.bind(db);
        vi.spyOn(db, 'insert').mockImplementation((table) => {
            if ((table as unknown) === auditLogs) throw new Error('D1_ERROR: Network connection lost.');
            return realInsert(table);
        });

        const response = await sendSlip(a.paymentId);

        expect(response.status).toBe(400);
        expect((await response.json()).error).toContain('ยอดเงินในสลิปไม่ตรง');
        expect((await paymentRow(a.paymentId)).status).toBe('pending');
    });
});
