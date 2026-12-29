import { describe, it, expect, vi, beforeEach } from 'vitest';

// ============================================================
// MOCKS
// ============================================================

vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('@/lib/auth/rate-limit', () => ({
    consumeAuthRateLimit: vi.fn().mockResolvedValue({ success: true, remaining: 10, resetTime: Date.now() + 60000 }),
    authRateLimitUnavailableResponse: vi.fn().mockImplementation(
        () => new Response(JSON.stringify({ error: 'Service temporarily unavailable.' }), { status: 503 })
    ),
}));

vi.mock('@/lib/commerce/stripe', () => ({
    stripe: {
        checkout: {
            sessions: {
                create: vi.fn().mockResolvedValue({ url: 'https://checkout.stripe.com/test', id: 'cs_test_123' }),
            },
        },
        webhooks: {
            constructEventAsync: vi.fn(),
        },
    },
}));

vi.mock('@/lib/notifications/email', () => ({
    sendPaymentConfirmation: vi.fn().mockResolvedValue(undefined),
    sendEnrollmentEmail: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/commerce/payment-recipient', () => ({
    loadPaymentRecipient: vi.fn().mockResolvedValue(null),
}));

vi.mock('@paralleldrive/cuid2', () => ({
    createId: vi.fn().mockReturnValue('mock-cuid'),
}));

vi.mock('@/lib/security/rate-limit', () => ({
    checkRateLimit: vi.fn().mockReturnValue({ success: true, remaining: 10, resetTime: Date.now() + 60000 }),
    getClientIP: vi.fn().mockReturnValue('127.0.0.1'),
    getClientThrottleKey: vi.fn().mockReturnValue('127.0.0.1'),
    rateLimits: {
        auth: { maxRequests: 5, windowMs: 60000 },
        sensitive: { maxRequests: 10, windowMs: 60000 },
        general: { maxRequests: 100, windowMs: 60000 },
    },
    rateLimitResponse: vi.fn().mockReturnValue(
        new Response(JSON.stringify({ error: 'Too many requests' }), { status: 429 })
    ),
}));

vi.mock('@/lib/certificates/issuance', () => ({
    issueCertificate: vi.fn().mockResolvedValue({ certificate: { certificateCode: 'CERT-001' }, isNew: true }),
}));

// Stateful mock DB
const mockDb = {
    // Configurable results
    selectResults: [] as unknown[],
    queryFindFirstResult: null as unknown,
    insertCalled: false,
    updateSetData: null as Record<string, unknown> | null,
    transactionCalled: false,
};

function makeWhereResult() {
    const result = Promise.resolve(mockDb.selectResults);
    (result as unknown as Record<string, unknown>).limit = vi.fn().mockImplementation(() => Promise.resolve(mockDb.selectResults));
    return result;
}

vi.mock('@/lib/db', () => ({
    db: {
        select: vi.fn().mockImplementation(() => ({
            from: vi.fn().mockImplementation(() => ({
                where: vi.fn().mockImplementation(() => makeWhereResult()),
                leftJoin: vi.fn().mockReturnValue({
                    where: vi.fn().mockReturnValue({
                        limit: vi.fn().mockResolvedValue(mockDb.selectResults),
                        orderBy: vi.fn().mockResolvedValue(mockDb.selectResults),
                    }),
                }),
                innerJoin: vi.fn().mockReturnValue({
                    where: vi.fn().mockReturnValue({
                        orderBy: vi.fn().mockResolvedValue([]),
                    }),
                }),
                orderBy: vi.fn().mockResolvedValue(mockDb.selectResults),
            })),
        })),
        insert: vi.fn().mockReturnValue({
            values: vi.fn().mockImplementation(() => {
                mockDb.insertCalled = true;
                return Promise.resolve();
            }),
        }),
        update: vi.fn().mockReturnValue({
            set: vi.fn().mockImplementation((data: Record<string, unknown>) => {
                mockDb.updateSetData = data;
                return { where: vi.fn().mockResolvedValue([{ affectedRows: 1 }]) };
            }),
        }),
        delete: vi.fn().mockReturnValue({
            where: vi.fn().mockResolvedValue(undefined),
        }),
        query: {
            courses: {
                findFirst: vi.fn().mockImplementation(() => Promise.resolve(mockDb.queryFindFirstResult)),
            },
            enrollments: {
                findFirst: vi.fn().mockImplementation(() => Promise.resolve(mockDb.queryFindFirstResult)),
            },
            payments: {
                findFirst: vi.fn().mockImplementation(() => Promise.resolve(mockDb.queryFindFirstResult)),
            },
        },
        transaction: vi.fn().mockImplementation(async (fn: (tx: Record<string, unknown>) => unknown) => {
            mockDb.transactionCalled = true;
            return fn({
                insert: vi.fn().mockReturnValue({
                    values: vi.fn().mockImplementation(() => Object.assign(
                        Promise.resolve([{ affectedRows: 1 }]),
                        { onConflictDoNothing: vi.fn().mockResolvedValue([{ affectedRows: 1 }]) },
                    )),
                    select: vi.fn().mockImplementation(() => Object.assign(
                        Promise.resolve([{ affectedRows: 1 }]),
                        { onConflictDoNothing: vi.fn().mockResolvedValue([{ affectedRows: 1 }]) },
                    )),
                }),
                update: vi.fn().mockReturnValue({
                    set: vi.fn().mockImplementation((data: Record<string, unknown>) => {
                        mockDb.updateSetData = data;
                        return { where: vi.fn().mockResolvedValue([{ affectedRows: 1 }]) };
                    }),
                }),
                delete: vi.fn().mockReturnValue({
                    where: vi.fn().mockResolvedValue([{ affectedRows: 0 }]),
                }),
                batch: vi.fn().mockImplementation(async (queries: Promise<unknown>[]) => Promise.all(queries)),
                query: {
                    courses: {
                        findFirst: vi.fn().mockImplementation(() => Promise.resolve(mockDb.queryFindFirstResult)),
                    },
                },
                select: vi.fn().mockImplementation(() => ({
                    from: vi.fn().mockImplementation(() => ({
                        where: vi.fn().mockImplementation(() => ({
                            // Fulfillment reads the payment with .limit(1).for('update').
                            limit: vi.fn().mockImplementation(() => Object.assign(
                                Promise.resolve(mockDb.selectResults),
                                { for: vi.fn().mockResolvedValue(mockDb.selectResults) },
                            )),
                        })),
                        innerJoin: vi.fn().mockReturnValue({
                            where: vi.fn().mockResolvedValue([]),
                        }),
                    })),
                })),
            });
        }),
    },
}));

import { auth } from '@/lib/auth';
import { stripe } from '@/lib/commerce/stripe';
import { consumeAuthRateLimit } from '@/lib/auth/rate-limit';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { db } from '@/lib/db';
import { loadPaymentRecipient } from '@/lib/commerce/payment-recipient';
import { sendEnrollmentEmail, sendPaymentConfirmation } from '@/lib/notifications/email';

const mockedAuth = vi.mocked(auth);
const mockedAuthRateLimit = vi.mocked(consumeAuthRateLimit);
const mockedRateLimit = vi.mocked(checkRateLimit);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mockedStripe = stripe as any;

// Helper: authenticated session
const studentSession = {
    user: { id: 'user-1', role: 'student', name: 'Test User', email: 'test@example.com' },
    expires: new Date(Date.now() + 86400000).toISOString(),
};

// Helper: sample course
const publishedCourse = {
    id: 'course-1',
    title: 'Test Course',
    slug: 'test-course',
    price: '990',
    promoPrice: null,
    promoStartsAt: null,
    promoEndsAt: null,
    status: 'published',
    description: 'A test course',
    thumbnailUrl: null,
    lessons: [{ id: 'lesson-1' }],
};

const promoCourse = {
    ...publishedCourse,
    price: '1990',
    promoPrice: '990',
    promoStartsAt: new Date(Date.now() - 86400000),
    promoEndsAt: new Date(Date.now() + 86400000),
};

function makeJsonRequest(url: string, body: Record<string, unknown>) {
    return new Request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
}

function resetMocks() {
    vi.clearAllMocks();
    mockedAuthRateLimit.mockResolvedValue({ success: true, remaining: 10, resetTime: Date.now() + 60000 });
    mockDb.selectResults = [];
    mockDb.queryFindFirstResult = null;
    mockDb.insertCalled = false;
    mockDb.updateSetData = null;
    mockDb.transactionCalled = false;
    mockedRateLimit.mockReturnValue({ success: true, remaining: 10, resetTime: Date.now() + 60000 });
}

// ============================================================
// STRIPE CHECKOUT
// ============================================================
describe('POST /api/stripe/checkout', () => {
    beforeEach(() => {
        resetMocks();
        mockedAuth.mockResolvedValue(studentSession as never);
    });

    async function callCheckout(body: Record<string, unknown>) {
        const mod = await import('@/app/api/stripe/checkout/route');
        return mod.POST(makeJsonRequest('http://localhost:3000/api/stripe/checkout', body));
    }

    it('should return 401 for unauthenticated', async () => {
        mockedAuth.mockResolvedValue(null as never);
        const res = await callCheckout({ courseId: 'course-1' });
        expect(res.status).toBe(401);
    });

    it('should return 429 when rate limited', async () => {
        mockedAuthRateLimit.mockResolvedValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 60000 });
        const res = await callCheckout({ courseId: 'course-1' });
        expect(res.status).toBe(429);
    });

    it('should fail closed with 503 when durable rate limiting is unavailable', async () => {
        mockedAuthRateLimit.mockRejectedValueOnce(new Error('db unavailable'));
        const res = await callCheckout({ courseId: 'course-1' });
        expect(res.status).toBe(503);
    });

    it('should reject unpublished course', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue({ ...publishedCourse, status: 'draft' } as never);
        const res = await callCheckout({ courseId: 'course-1' });
        expect(res.status).toBe(404);
    });

    it('should reject non-existent course', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue(null as never);
        const res = await callCheckout({ courseId: 'nonexistent' });
        expect(res.status).toBe(404);
    });

    it('should reject checkout for a published course with no lessons', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue({ ...publishedCourse, lessons: [] } as never);
        vi.mocked(db.query.enrollments.findFirst).mockResolvedValue(null as never);

        const res = await callCheckout({ courseId: 'course-1' });

        expect(res.status).toBe(409);
        await expect(res.json()).resolves.toEqual({ error: 'COURSE_NOT_READY' });
        expect(mockedStripe.checkout.sessions.create).not.toHaveBeenCalled();
    });

    it('should create checkout session for published course', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue(publishedCourse as never);
        mockDb.selectResults = []; // no existing pending payment
        const res = await callCheckout({ courseId: 'course-1' });
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data.url).toBeTruthy();
        expect(data.sessionId).toBeTruthy();
    });

    it('accepts and ignores an exposure id sent by pages loaded before attribution was removed', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue(publishedCourse as never);
        mockDb.selectResults = [];
        const res = await callCheckout({ courseId: 'course-1', exposureId: '11111111-1111-4111-8111-111111111111' });
        expect(res.status).toBe(200);
        expect(db.insert).toHaveBeenCalledTimes(1);
    });

    it('sends Stripe a plain-text description, without HTML entities', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue({
            ...publishedCourse,
            description: '<p>เรียน HTML &amp; CSS</p><p>สร้างเว็บแรก</p>',
        } as never);
        mockDb.selectResults = [];
        const res = await callCheckout({ courseId: 'course-1' });
        expect(res.status).toBe(200);
        const stripeCall = (mockedStripe.checkout.sessions.create as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
        expect(stripeCall?.line_items?.[0]?.price_data?.product_data?.description).toBe('เรียน HTML & CSS สร้างเว็บแรก');
    });

    it('should use promo price when promo is active', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue(promoCourse as never);
        mockDb.selectResults = [];
        const res = await callCheckout({ courseId: 'course-1' });
        expect(res.status).toBe(200);
        // Verify Stripe was called with promo price (990 * 100 = 99000 satang)
        const stripeCall = (mockedStripe.checkout.sessions.create as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
        expect(stripeCall?.line_items?.[0]?.price_data?.unit_amount).toBe(99000);
    });

    it('should create a new immutable payment attempt instead of reusing pending state', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue(publishedCourse as never);
        mockDb.selectResults = [{
            id: 'stale-pending',
            userId: 'user-1',
            courseId: 'course-1',
            amount: '490.00',
            status: 'pending',
            method: 'stripe',
        }];

        const res = await callCheckout({ courseId: 'course-1' });

        expect(res.status).toBe(200);
        expect(db.insert).toHaveBeenCalled();
        expect(db.update).not.toHaveBeenCalled();
    });

    it('should bind Stripe retries to the new payment attempt id and propagate paymentId into payment_intent_data.metadata', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue({
            ...publishedCourse,
            thumbnailUrl: 'cdn.example.com/thumb.png',
        } as never);

        const res = await callCheckout({ courseId: 'course-1' });

        expect(res.status).toBe(200);
        const createCall = (mockedStripe.checkout.sessions.create as ReturnType<typeof vi.fn>).mock.calls[0];
        const paymentId = createCall?.[0]?.metadata?.paymentId;
        expect(paymentId).toBeTruthy();
        expect(createCall?.[0]?.payment_intent_data?.metadata).toMatchObject({
            paymentId,
            userId: 'user-1',
            courseId: 'course-1',
            type: 'course',
        });
        expect(createCall?.[0]?.line_items?.[0]?.price_data?.product_data?.images).toEqual([
            'https://cdn.example.com/thumb.png',
        ]);
        expect(createCall?.[1]).toEqual({ idempotencyKey: `checkout:${paymentId}` });
    });

    it('marks the pending local payment failed when Stripe session creation throws', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue(publishedCourse as never);
        (mockedStripe.checkout.sessions.create as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('Stripe timeout'));

        const res = await callCheckout({ courseId: 'course-1' });

        expect(res.status).toBe(500);
        expect(db.insert).toHaveBeenCalledTimes(1);
        expect(mockDb.updateSetData).toEqual({ status: 'failed' });
    });

    it('blocks creating a duplicate Stripe checkout while a verifying payment exists for the same course', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue(publishedCourse as never);
        mockDb.selectResults = [{ id: 'pay-verifying-1', status: 'verifying' }];

        const res = await callCheckout({ courseId: 'course-1' });

        expect(res.status).toBe(409);
        expect(db.insert).not.toHaveBeenCalled();
        expect(mockedStripe.checkout.sessions.create).not.toHaveBeenCalled();
    });

    it('does not create a payment or provider session after the reviewed price changes', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue(publishedCourse as never);
        const res = await callCheckout({ courseId: 'course-1', expectedAmount: '490.00' });
        expect(res.status).toBe(409);
        expect(db.insert).not.toHaveBeenCalled();
        expect(mockedStripe.checkout.sessions.create).not.toHaveBeenCalled();
    });

    it('rejects a coupon id now that coupons are retired, instead of charging the full price', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue(publishedCourse as never);
        const res = await callCheckout({ courseId: 'course-1', couponId: 'any-coupon' });
        expect(res.status).toBe(400);
        expect(db.insert).not.toHaveBeenCalled();
        expect(mockedStripe.checkout.sessions.create).not.toHaveBeenCalled();
    });
});

// ============================================================
// STRIPE WEBHOOK
// ============================================================
describe('POST /api/stripe/webhook', () => {
    beforeEach(resetMocks);

    async function callWebhook(body: string = '{}') {
        // Mock next/headers for webhook
        vi.doMock('next/headers', () => ({
            headers: vi.fn().mockResolvedValue(new Map([['stripe-signature', 'sig_test']])),
        }));

        const mod = await import('@/app/api/stripe/webhook/route');
        return mod.POST(new Request('http://localhost:3000/api/stripe/webhook', {
            method: 'POST',
            body,
            headers: { 'stripe-signature': 'sig_test' },
        }));
    }

    it('should return 400 for invalid signature', async () => {
        (mockedStripe.webhooks.constructEventAsync as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Invalid sig'));
        const res = await callWebhook('invalid');
        expect(res.status).toBe(400);
    });

    it('should process checkout.session.completed and create enrollment', async () => {
        (mockedStripe.webhooks.constructEventAsync as ReturnType<typeof vi.fn>).mockResolvedValue({
            id: 'evt_course_completed',
            type: 'checkout.session.completed',
            data: {
                object: {
                    metadata: { paymentId: 'pay-1', userId: 'user-1', courseId: 'course-1', type: 'course' },
                    payment_intent: 'pi_test',
                    payment_status: 'paid',
                    amount_total: 99000,
                    currency: 'thb',
                    customer_details: { email: 'test@example.com', name: 'Test' },
                },
            },
        });

        vi.mocked(db.query.enrollments.findFirst).mockResolvedValue(null as never); // not enrolled
        vi.mocked(db.query.courses.findFirst).mockResolvedValue(publishedCourse as never);
        mockDb.selectResults = [{ id: 'pay-1', userId: 'user-1', courseId: 'course-1', bundleId: null, amount: '990', currency: 'THB', method: 'stripe', stripePaymentId: null, status: 'pending' }];

        const res = await callWebhook('valid-body');
        expect(res.status).toBe(200);
        expect(mockDb.updateSetData?.status).toBe('completed');
    });

    function completedSessionWithPayerDetails(customerDetails: { email: string; name: string }) {
        (mockedStripe.webhooks.constructEventAsync as ReturnType<typeof vi.fn>).mockResolvedValue({
            id: 'evt_course_payer_details',
            type: 'checkout.session.completed',
            data: {
                object: {
                    metadata: { paymentId: 'pay-1', userId: 'user-1', courseId: 'course-1', type: 'course' },
                    payment_intent: 'pi_test',
                    payment_status: 'paid',
                    amount_total: 99000,
                    currency: 'thb',
                    customer_details: customerDetails,
                },
            },
        });
        vi.mocked(db.query.enrollments.findFirst).mockResolvedValue(null as never);
        // Fulfillment reads the course inside the transaction to build the email details.
        mockDb.queryFindFirstResult = publishedCourse;
        mockDb.selectResults = [{ id: 'pay-1', userId: 'user-1', courseId: 'course-1', bundleId: null, amount: '990', currency: 'THB', method: 'stripe', stripePaymentId: null, status: 'pending' }];
    }

    it('sends the receipt and enrollment emails to the paying account, not the address typed at Checkout', async () => {
        completedSessionWithPayerDetails({ email: 'someone-else@example.test', name: '<a href="https://attacker.example">x</a>' });
        vi.mocked(loadPaymentRecipient).mockResolvedValue({ email: 'owner@example.test', name: 'Account Owner' });

        const res = await callWebhook('valid-body');

        expect(res.status).toBe(200);
        expect(loadPaymentRecipient).toHaveBeenCalledWith('user-1');
        await vi.waitFor(() => expect(sendEnrollmentEmail).toHaveBeenCalled());
        expect(sendPaymentConfirmation).toHaveBeenCalledWith(expect.objectContaining({ email: 'owner@example.test', name: 'Account Owner', paymentId: 'pay-1' }));
        expect(sendEnrollmentEmail).toHaveBeenCalledWith(expect.objectContaining({ email: 'owner@example.test', name: 'Account Owner' }));
        const sent = JSON.stringify([vi.mocked(sendPaymentConfirmation).mock.calls, vi.mocked(sendEnrollmentEmail).mock.calls]);
        expect(sent).not.toContain('someone-else@example.test');
        expect(sent).not.toContain('attacker.example');
    });

    it('sends no payment emails when the paying account has no email address', async () => {
        completedSessionWithPayerDetails({ email: 'someone-else@example.test', name: 'Payer' });
        vi.mocked(loadPaymentRecipient).mockResolvedValue(null);

        const res = await callWebhook('valid-body');

        expect(res.status).toBe(200);
        expect(mockDb.updateSetData?.status).toBe('completed');
        await vi.waitFor(() => expect(loadPaymentRecipient).toHaveBeenCalledWith('user-1'));
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(sendPaymentConfirmation).not.toHaveBeenCalled();
        expect(sendEnrollmentEmail).not.toHaveBeenCalled();
    });

    it('should skip duplicate enrollment on webhook retry', async () => {
        (mockedStripe.webhooks.constructEventAsync as ReturnType<typeof vi.fn>).mockResolvedValue({
            id: 'evt_course_retry',
            type: 'checkout.session.completed',
            data: {
                object: {
                    metadata: { paymentId: 'pay-1', userId: 'user-1', courseId: 'course-1', type: 'course' },
                    payment_intent: 'pi_test',
                    payment_status: 'paid',
                    amount_total: 99000,
                    currency: 'thb',
                    customer_details: { email: 'test@example.com', name: 'Test' },
                },
            },
        });

        vi.mocked(db.query.enrollments.findFirst).mockResolvedValue({ id: 'enroll-1' } as never); // already enrolled
        mockDb.selectResults = [{ id: 'pay-1', userId: 'user-1', courseId: 'course-1', bundleId: null, amount: '990', currency: 'THB', method: 'stripe', stripePaymentId: null, status: 'pending' }];

        const res = await callWebhook('valid-body');
        expect(res.status).toBe(200);
        // insert should not be called for enrollment (already exists)
    });

    it('should not fulfill checkout session unless Stripe marks it paid', async () => {
        (mockedStripe.webhooks.constructEventAsync as ReturnType<typeof vi.fn>).mockResolvedValue({
            id: 'evt_unpaid',
            type: 'checkout.session.completed',
            data: {
                object: {
                    metadata: { paymentId: 'pay-1', userId: 'user-1', courseId: 'course-1', type: 'course' },
                    payment_intent: 'pi_test',
                    payment_status: 'unpaid',
                    amount_total: 99000,
                    currency: 'thb',
                },
            },
        });

        mockDb.selectResults = [{ id: 'pay-1', userId: 'user-1', courseId: 'course-1', bundleId: null, amount: '990', currency: 'THB', status: 'pending' }];

        const res = await callWebhook('valid-body');
        expect(res.status).toBe(200);
        expect(mockDb.transactionCalled).toBe(false);
        expect(mockDb.updateSetData).toBeNull();
    });

    it('should never restore access from a refunded Stripe payment', async () => {
        (mockedStripe.webhooks.constructEventAsync as ReturnType<typeof vi.fn>).mockResolvedValue({
            id: 'evt_refunded_replay',
            type: 'checkout.session.completed',
            data: {
                object: {
                    metadata: { paymentId: 'pay-1', userId: 'user-1', courseId: 'course-1', type: 'course' },
                    payment_intent: 'pi_test',
                    payment_status: 'paid',
                    amount_total: 99000,
                    currency: 'thb',
                },
            },
        });
        mockDb.selectResults = [{
            id: 'pay-1',
            userId: 'user-1',
            courseId: 'course-1',
            bundleId: null,
            amount: '990.00',
            currency: 'THB',
            method: 'stripe',
            status: 'refunded',
        }];

        const res = await callWebhook('valid-body');

        expect(res.status).toBe(200);
        expect(mockDb.transactionCalled).toBe(true);
        expect(mockDb.updateSetData?.status).not.toBe('completed');
    });

    it('should require exact target metadata before entering fulfillment', async () => {
        (mockedStripe.webhooks.constructEventAsync as ReturnType<typeof vi.fn>).mockResolvedValue({
            id: 'evt_missing_target',
            type: 'checkout.session.completed',
            data: {
                object: {
                    metadata: { paymentId: 'pay-1', userId: 'user-1', type: 'course' },
                    payment_intent: 'pi_test',
                    payment_status: 'paid',
                    amount_total: 99000,
                    currency: 'thb',
                },
            },
        });
        mockDb.selectResults = [{
            id: 'pay-1',
            userId: 'user-1',
            courseId: 'course-1',
            bundleId: null,
            amount: '990.00',
            currency: 'THB',
            method: 'stripe',
            status: 'pending',
        }];

        const res = await callWebhook('valid-body');

        expect(res.status).toBe(200);
        expect(mockDb.transactionCalled).toBe(false);
        expect(mockDb.updateSetData).toBeNull();
    });

    it('should reject a Stripe session bound to a different payment owner', async () => {
        (mockedStripe.webhooks.constructEventAsync as ReturnType<typeof vi.fn>).mockResolvedValue({
            id: 'evt_owner_mismatch',
            type: 'checkout.session.completed',
            data: {
                object: {
                    metadata: { paymentId: 'pay-1', userId: 'user-1', courseId: 'course-1', type: 'course' },
                    payment_intent: 'pi_test',
                    payment_status: 'paid',
                    amount_total: 99000,
                    currency: 'thb',
                },
            },
        });
        mockDb.selectResults = [{
            id: 'pay-1', userId: 'user-2', courseId: 'course-1', bundleId: null,
            amount: '990.00', currency: 'THB', method: 'stripe', stripePaymentId: null, status: 'pending',
        }];

        const res = await callWebhook('valid-body');

        expect(res.status).toBe(200);
        expect(mockDb.updateSetData).toBeNull();
    });

    it('should reject a Stripe amount that does not match the immutable attempt', async () => {
        (mockedStripe.webhooks.constructEventAsync as ReturnType<typeof vi.fn>).mockResolvedValue({
            id: 'evt_amount_mismatch',
            type: 'checkout.session.completed',
            data: {
                object: {
                    metadata: { paymentId: 'pay-1', userId: 'user-1', courseId: 'course-1', type: 'course' },
                    payment_intent: 'pi_test',
                    payment_status: 'paid',
                    amount_total: 100,
                    currency: 'thb',
                },
            },
        });
        mockDb.selectResults = [{
            id: 'pay-1', userId: 'user-1', courseId: 'course-1', bundleId: null,
            amount: '990.00', currency: 'THB', method: 'stripe', stripePaymentId: null, status: 'pending',
        }];

        const res = await callWebhook('valid-body');

        expect(res.status).toBe(200);
        expect(mockDb.updateSetData).toBeNull();
    });

    it('should repair entitlement idempotently without rewriting an already completed payment', async () => {
        (mockedStripe.webhooks.constructEventAsync as ReturnType<typeof vi.fn>).mockResolvedValue({
            id: 'evt_completed_repair',
            type: 'checkout.session.completed',
            data: {
                object: {
                    metadata: { paymentId: 'pay-1', userId: 'user-1', courseId: 'course-1', type: 'course' },
                    payment_intent: 'pi_test',
                    payment_status: 'paid',
                    amount_total: 99000,
                    currency: 'thb',
                },
            },
        });
        mockDb.selectResults = [{
            id: 'pay-1', userId: 'user-1', courseId: 'course-1', bundleId: null,
            amount: '990.00', currency: 'THB', method: 'stripe', stripePaymentId: 'pi_test', status: 'completed',
        }];

        const res = await callWebhook('valid-body');

        expect(res.status).toBe(200);
        expect(mockDb.updateSetData).toBeNull();
    });

    it('should return 500 and not mark completed when fulfillment transaction fails', async () => {
        (mockedStripe.webhooks.constructEventAsync as ReturnType<typeof vi.fn>).mockResolvedValue({
            id: 'evt_transaction_failure',
            type: 'checkout.session.completed',
            data: {
                object: {
                    metadata: { paymentId: 'pay-1', userId: 'user-1', courseId: 'course-1', type: 'course' },
                    payment_intent: 'pi_test',
                    payment_status: 'paid',
                    amount_total: 99000,
                    currency: 'thb',
                    customer_details: { email: 'test@example.com', name: 'Test' },
                },
            },
        });

        mockDb.selectResults = [{ id: 'pay-1', userId: 'user-1', courseId: 'course-1', bundleId: null, amount: '990', currency: 'THB', status: 'pending' }];
        vi.mocked(db.transaction).mockImplementationOnce(async () => {
            throw new Error('enrollment insert failed');
        });

        const res = await callWebhook('valid-body');
        expect(res.status).toBe(500);
        expect(mockDb.updateSetData?.status).not.toBe('completed');
    });

    it('should skip duplicate Stripe events without fulfilling again', async () => {
        (mockedStripe.webhooks.constructEventAsync as ReturnType<typeof vi.fn>).mockResolvedValue({
            id: 'evt_123',
            type: 'checkout.session.completed',
            data: {
                object: {
                    metadata: { paymentId: 'pay-1', userId: 'user-1', courseId: 'course-1', type: 'course' },
                    payment_intent: 'pi_test',
                    payment_status: 'paid',
                    amount_total: 99000,
                    currency: 'thb',
                },
            },
        });

        mockDb.selectResults = [{ id: 'pay-1', userId: 'user-1', courseId: 'course-1', bundleId: null, amount: '990', currency: 'THB', status: 'pending' }];
        vi.mocked(db.transaction).mockImplementationOnce(async () => {
            throw new Error("Duplicate entry 'evt_123' for key 'stripe_events_id'");
        });

        const res = await callWebhook('valid-body');
        expect(res.status).toBe(200);
        expect(mockDb.updateSetData?.status).not.toBe('completed');
    });

    it('should handle missing metadata gracefully', async () => {
        (mockedStripe.webhooks.constructEventAsync as ReturnType<typeof vi.fn>).mockResolvedValue({
            type: 'checkout.session.completed',
            data: {
                object: { metadata: {}, payment_intent: 'pi_test' },
            },
        });

        const res = await callWebhook('valid-body');
        expect(res.status).toBe(200); // returns received: true, no error
    });
});

// ============================================================
// ENROLL (free courses and verified payments)
// ============================================================
describe('POST /api/enroll', () => {
    beforeEach(() => {
        resetMocks();
        mockedAuth.mockResolvedValue(studentSession as never);
    });

    async function callEnroll(body: Record<string, unknown>) {
        const mod = await import('@/app/api/enroll/route');
        return mod.POST(makeJsonRequest('http://localhost:3000/api/enroll', body));
    }

    it('should return 401 for unauthenticated', async () => {
        mockedAuth.mockResolvedValue(null as never);
        const res = await callEnroll({ courseId: 'course-1' });
        expect(res.status).toBe(401);
    });

    it('should enroll in free course', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue({ ...publishedCourse, price: '0' } as never);
        vi.mocked(db.query.enrollments.findFirst).mockResolvedValue(null as never);
        const res = await callEnroll({ courseId: 'course-1' });
        expect(res.status).toBe(201);
    });

    it('should enroll in a paid course with an active 0-THB promotion', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue({
            ...promoCourse,
            promoPrice: '0.00',
        } as never);
        vi.mocked(db.query.enrollments.findFirst).mockResolvedValue(null as never);
        const res = await callEnroll({ courseId: 'course-1' });
        expect(res.status).toBe(201);
    });

    it('should reject if already enrolled', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue({ ...publishedCourse, price: '0' } as never);
        vi.mocked(db.query.enrollments.findFirst).mockResolvedValue({ id: 'enroll-1' } as never);
        const res = await callEnroll({ courseId: 'course-1' });
        expect(res.status).toBe(400);
    });

    it('should require payment for paid course without paymentId', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue(publishedCourse as never);
        vi.mocked(db.query.enrollments.findFirst).mockResolvedValue(null as never);
        const res = await callEnroll({ courseId: 'course-1' });
        expect(res.status).toBe(402);
    });

    it('should reject negative course or promo prices as non-free (402 defense-in-depth)', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValueOnce({ ...publishedCourse, price: '-100.00' } as never);
        vi.mocked(db.query.enrollments.findFirst).mockResolvedValueOnce(null as never);
        const negCourseRes = await callEnroll({ courseId: 'course-1' });
        expect(negCourseRes.status).toBe(402);

        vi.mocked(db.query.courses.findFirst).mockResolvedValueOnce({ ...promoCourse, promoPrice: '-1.00' } as never);
        vi.mocked(db.query.enrollments.findFirst).mockResolvedValueOnce(null as never);
        const negPromoRes = await callEnroll({ courseId: 'course-1' });
        expect(negPromoRes.status).toBe(402);
    });

    it('should reject unpublished course', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue({ ...publishedCourse, status: 'draft' } as never);
        const res = await callEnroll({ courseId: 'course-1' });
        expect(res.status).toBe(404);
    });

    it('should reject paid course even when a completed paymentId is supplied', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue(publishedCourse as never);
        vi.mocked(db.query.enrollments.findFirst).mockResolvedValue(null as never);
        vi.mocked(db.query.payments.findFirst).mockResolvedValue({ id: 'pay-1', status: 'completed' } as never);
        const res = await callEnroll({ courseId: 'course-1', paymentId: 'pay-1' });
        expect(res.status).toBe(402);
        expect(db.query.payments.findFirst).not.toHaveBeenCalled();
        expect(mockDb.transactionCalled).toBe(false);
    });

    it('should reject paid course with no lessons even when paymentId is supplied', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue({ ...publishedCourse, lessons: [] } as never);
        vi.mocked(db.query.enrollments.findFirst).mockResolvedValue(null as never);
        vi.mocked(db.query.payments.findFirst).mockResolvedValue({ id: 'pay-1', status: 'completed' } as never);

        const res = await callEnroll({ courseId: 'course-1', paymentId: 'pay-1' });

        expect(res.status).toBe(402);
        expect(db.query.payments.findFirst).not.toHaveBeenCalled();
        expect(mockDb.transactionCalled).toBe(false);
    });

    it('should reject paid course with invalid paymentId', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue(publishedCourse as never);
        vi.mocked(db.query.enrollments.findFirst).mockResolvedValue(null as never);
        vi.mocked(db.query.payments.findFirst).mockResolvedValue(null as never);
        const res = await callEnroll({ courseId: 'course-1', paymentId: 'fake-pay' });
        expect(res.status).toBe(402);
    });

    it('should reject malformed JSON and unexpected extra fields on POST /api/enroll', async () => {
        const mod = await import('@/app/api/enroll/route');
        const badJsonRes = await mod.POST(new Request('http://localhost:3000/api/enroll', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{bad-json',
        }));
        expect(badJsonRes.status).toBe(400);

        const extraFieldRes = await callEnroll({ courseId: 'course-1', extra: 'nope' });
        expect(extraFieldRes.status).toBe(400);
    });

    it('should block a revoked free course with 403', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue({ ...publishedCourse, price: '0' } as never);
        vi.mocked(db.query.enrollments.findFirst).mockResolvedValue({
            id: 'enroll-revoked',
            revokedAt: new Date(),
        } as never);

        const res = await callEnroll({ courseId: 'course-1' });
        expect(res.status).toBe(403);
        expect(mockDb.transactionCalled).toBe(false);
    });

    it('should return 429 when rate limited', async () => {
        mockedAuthRateLimit.mockResolvedValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 60000 });
        const res = await callEnroll({ courseId: 'course-1' });
        expect(res.status).toBe(429);
    });

    it('should fail closed with 503 when durable rate limiting is unavailable', async () => {
        mockedAuthRateLimit.mockRejectedValueOnce(new Error('Auth rate limiter unavailable'));
        const res = await callEnroll({ courseId: 'course-1' });
        expect(res.status).toBe(503);
    });

    it('should reject missing courseId', async () => {
        const res = await callEnroll({});
        expect(res.status).toBe(400);
    });
});

// ============================================================
// DIRECT FREE ENROLLMENT READINESS
// ============================================================
describe('POST /api/enrollments', () => {
    beforeEach(() => {
        resetMocks();
        mockedAuth.mockResolvedValue(studentSession as never);
    });

    it('should reject a free published course with no lessons', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue({ ...publishedCourse, price: '0', lessons: [] } as never);
        vi.mocked(db.query.enrollments.findFirst).mockResolvedValue(null as never);

        const mod = await import('@/app/api/enrollments/route');
        const res = await mod.POST(makeJsonRequest('http://localhost:3000/api/enrollments', { courseId: 'course-1' }));

        expect(res.status).toBe(409);
        await expect(res.json()).resolves.toEqual({ error: 'COURSE_NOT_READY' });
    });

    it('should enroll in a paid course with an active 0-THB promotion (201, not 402)', async () => {
        vi.mocked(db.query.courses.findFirst).mockResolvedValue({
            ...promoCourse,
            promoPrice: '0.00',
        } as never);
        vi.mocked(db.query.enrollments.findFirst).mockResolvedValue(null as never);

        const mod = await import('@/app/api/enrollments/route');
        const res = await mod.POST(makeJsonRequest('http://localhost:3000/api/enrollments', { courseId: 'course-1' }));

        expect(res.status).toBe(201);
        await expect(res.json()).resolves.toMatchObject({
            course: { id: 'course-1', slug: 'test-course' },
        });
    });

    it('should reject malformed JSON and unexpected extra fields on POST /api/enrollments', async () => {
        const mod = await import('@/app/api/enrollments/route');
        const badJsonRes = await mod.POST(new Request('http://localhost:3000/api/enrollments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{bad-json',
        }));
        expect(badJsonRes.status).toBe(400);

        const extraFieldRes = await mod.POST(makeJsonRequest('http://localhost:3000/api/enrollments', { courseId: 'course-1', extra: true }));
        expect(extraFieldRes.status).toBe(400);
    });
});

// ============================================================
// BUNDLE CHECKOUT
// ============================================================
describe('POST /api/stripe/bundle-checkout', () => {
    beforeEach(() => {
        resetMocks();
        mockedAuth.mockResolvedValue(studentSession as never);
    });

    async function callBundleCheckout(body: Record<string, unknown>) {
        const mod = await import('@/app/api/stripe/bundle-checkout/route');
        return mod.POST(makeJsonRequest('http://localhost:3000/api/stripe/bundle-checkout', body));
    }

    it('should return 401 for unauthenticated', async () => {
        mockedAuth.mockResolvedValue(null as never);
        const res = await callBundleCheckout({ bundleId: 'bundle-1' });
        expect(res.status).toBe(401);
    });

    it('should reject unpublished bundle', async () => {
        mockDb.selectResults = [{ id: 'bundle-1', status: 'draft', price: '1990' }];

        // Override: first select for bundle → draft
        const origSelect = vi.mocked(db.select);
        origSelect.mockReturnValueOnce({
            from: vi.fn().mockReturnValue({
                where: vi.fn().mockReturnValue({
                    limit: vi.fn().mockResolvedValue([{ id: 'bundle-1', status: 'draft', price: '1990' }]),
                }),
            }),
        } as never);

        const res = await callBundleCheckout({ bundleId: 'bundle-1' });
        expect(res.status).toBe(404);
    });

    it('should reject free bundle', async () => {
        const origSelect = vi.mocked(db.select);
        origSelect.mockReturnValueOnce({
            from: vi.fn().mockReturnValue({
                where: vi.fn().mockReturnValue({
                    limit: vi.fn().mockResolvedValue([{ id: 'bundle-1', status: 'published', price: '0' }]),
                }),
            }),
        } as never);

        const res = await callBundleCheckout({ bundleId: 'bundle-1' });
        expect(res.status).toBe(400);
    });

    it('should return 429 when rate limited', async () => {
        mockedAuthRateLimit.mockResolvedValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 60000 });
        const res = await callBundleCheckout({ bundleId: 'bundle-1' });
        expect(res.status).toBe(429);
    });

    it('should fail closed with 503 when durable rate limiting is unavailable', async () => {
        mockedAuthRateLimit.mockRejectedValueOnce(new Error('db unavailable'));
        const res = await callBundleCheckout({ bundleId: 'bundle-1' });
        expect(res.status).toBe(503);
    });

    it('should create an immutable bundle attempt with a bound idempotency key', async () => {
        vi.mocked(db.select)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    where: vi.fn().mockReturnValue({
                        limit: vi.fn().mockResolvedValue([{
                            id: 'bundle-1', title: 'Backend Bundle', slug: 'backend-bundle',
                            status: 'published', price: '1990.00', thumbnailUrl: null,
                        }]),
                    }),
                }),
            } as never)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    innerJoin: vi.fn().mockReturnValue({
                        where: vi.fn().mockReturnValue({
                            orderBy: vi.fn().mockResolvedValue([{
                                courseId: 'course-1', courseTitle: 'Backend Basics', courseSlug: 'backend-basics', courseStatus: 'published',
                            }]),
                        }),
                    }),
                }),
            } as never)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    where: vi.fn().mockReturnValue({
                        groupBy: vi.fn().mockResolvedValue([{ courseId: 'course-1', lessonCount: 1 }]),
                    }),
                }),
            } as never);

        const res = await callBundleCheckout({ bundleId: 'bundle-1' });

        expect(res.status).toBe(200);
        const createCall = (mockedStripe.checkout.sessions.create as ReturnType<typeof vi.fn>).mock.calls[0];
        const paymentId = createCall?.[0]?.metadata?.paymentId;
        expect(paymentId).toBeTruthy();
        expect(createCall?.[0]?.payment_intent_data?.metadata).toMatchObject({
            paymentId,
            userId: 'user-1',
            bundleId: 'bundle-1',
            type: 'bundle',
        });
        expect(createCall?.[1]).toEqual({ idempotencyKey: `checkout:${paymentId}` });
        expect(db.insert).toHaveBeenCalled();
        expect(db.update).not.toHaveBeenCalled();
    });

    it('should reject checkout when a published child has no lessons', async () => {
        vi.mocked(db.select)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    where: vi.fn().mockReturnValue({
                        limit: vi.fn().mockResolvedValue([{
                            id: 'bundle-1', title: 'Backend Bundle', slug: 'backend-bundle',
                            status: 'published', price: '1990.00', thumbnailUrl: null,
                        }]),
                    }),
                }),
            } as never)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    innerJoin: vi.fn().mockReturnValue({
                        where: vi.fn().mockReturnValue({
                            orderBy: vi.fn().mockResolvedValue([{
                                courseId: 'course-1', courseTitle: 'Backend Basics', courseSlug: 'backend-basics', courseStatus: 'published',
                            }]),
                        }),
                    }),
                }),
            } as never)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    where: vi.fn().mockReturnValue({
                        groupBy: vi.fn().mockResolvedValue([]),
                    }),
                }),
            } as never);

        const res = await callBundleCheckout({ bundleId: 'bundle-1' });

        expect(res.status).toBe(409);
        await expect(res.json()).resolves.toEqual({ error: 'BUNDLE_NOT_READY' });
        expect(mockedStripe.checkout.sessions.create).not.toHaveBeenCalled();
        expect(db.insert).not.toHaveBeenCalled();
    });

    it('should reject checkout when a published bundle contains an archived child', async () => {
        vi.mocked(db.select)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    where: vi.fn().mockReturnValue({
                        limit: vi.fn().mockResolvedValue([{
                            id: 'bundle-1', title: 'Legacy Bundle', slug: 'legacy-bundle',
                            status: 'published', price: '1990.00', thumbnailUrl: null,
                        }]),
                    }),
                }),
            } as never)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    innerJoin: vi.fn().mockReturnValue({
                        where: vi.fn().mockReturnValue({
                            orderBy: vi.fn().mockResolvedValue([{
                                courseId: 'course-1', courseTitle: 'Archived Child', courseStatus: 'archived',
                            }]),
                        }),
                    }),
                }),
            } as never);

        const res = await callBundleCheckout({ bundleId: 'bundle-1' });

        expect(res.status).toBe(409);
        expect(mockedStripe.checkout.sessions.create).not.toHaveBeenCalled();
        expect(db.insert).not.toHaveBeenCalled();
    });
});

// ============================================================
// BUNDLE ENROLL
// ============================================================
describe('POST /api/bundles/enroll', () => {
    beforeEach(() => {
        resetMocks();
        mockedAuth.mockResolvedValue(studentSession as never);
    });

    async function callBundleEnroll(body: Record<string, unknown>) {
        const mod = await import('@/app/api/bundles/enroll/route');
        return mod.POST(makeJsonRequest('http://localhost:3000/api/bundles/enroll', body));
    }

    it('should return 401 for unauthenticated', async () => {
        mockedAuth.mockResolvedValue(null as never);
        const res = await callBundleEnroll({ bundleId: 'bundle-1' });
        expect(res.status).toBe(401);
    });

    it('should reject missing bundleId', async () => {
        const res = await callBundleEnroll({});
        expect(res.status).toBe(400);
    });

    it('should require payment for paid bundle', async () => {
        const origSelect = vi.mocked(db.select);
        origSelect.mockReturnValueOnce({
            from: vi.fn().mockReturnValue({
                where: vi.fn().mockReturnValue({
                    limit: vi.fn().mockResolvedValue([{ id: 'bundle-1', status: 'published', price: '1990' }]),
                }),
            }),
        } as never);

        const res = await callBundleEnroll({ bundleId: 'bundle-1' });
        expect(res.status).toBe(402);
    });

    it('should reject paid bundle even when paymentId is supplied', async () => {
        const origSelect = vi.mocked(db.select);
        // Bundle select
        origSelect.mockReturnValueOnce({
            from: vi.fn().mockReturnValue({
                where: vi.fn().mockReturnValue({
                    limit: vi.fn().mockResolvedValue([{ id: 'bundle-1', status: 'published', price: '1990' }]),
                }),
            }),
        } as never);

        const res = await callBundleEnroll({ bundleId: 'bundle-1', paymentId: 'pay-completed' });
        expect(res.status).toBe(402);
        expect(origSelect).toHaveBeenCalledTimes(1);
        expect(mockDb.transactionCalled).toBe(false);
    });

    it('should reject malformed JSON and unexpected extra fields on POST /api/bundles/enroll', async () => {
        const mod = await import('@/app/api/bundles/enroll/route');
        const badJsonRes = await mod.POST(new Request('http://localhost:3000/api/bundles/enroll', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{not-valid-json',
        }));
        expect(badJsonRes.status).toBe(400);

        const extraFieldRes = await callBundleEnroll({ bundleId: 'bundle-1', extra: true });
        expect(extraFieldRes.status).toBe(400);
    });

    it('should block a free bundle when any included course has a revoked enrollment', async () => {
        vi.mocked(db.select)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    where: vi.fn().mockReturnValue({
                        limit: vi.fn().mockResolvedValue([{ id: 'bundle-free', title: 'Free Bundle', status: 'published', price: '0.00' }]),
                    }),
                }),
            } as never)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    innerJoin: vi.fn().mockReturnValue({
                        where: vi.fn().mockResolvedValue([
                            { courseId: 'course-1', courseTitle: 'Course 1', courseSlug: 'course-1', courseStatus: 'published' },
                            { courseId: 'course-2', courseTitle: 'Course 2', courseSlug: 'course-2', courseStatus: 'published' },
                        ]),
                    }),
                }),
            } as never)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    where: vi.fn().mockResolvedValue([
                        { courseId: 'course-1', revokedAt: new Date() },
                    ]),
                }),
            } as never);

        const res = await callBundleEnroll({ bundleId: 'bundle-free' });
        expect(res.status).toBe(403);
        const body = await res.json();
        expect(body.error).toContain('ถูกระงับโดยผู้ดูแล');
        expect(mockDb.transactionCalled).toBe(false);
    });

    it('should enroll in a free published ready bundle with no revoked courses', async () => {
        vi.mocked(db.select)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    where: vi.fn().mockReturnValue({
                        limit: vi.fn().mockResolvedValue([{ id: 'bundle-free', title: 'Free Bundle', status: 'published', price: '0.00' }]),
                    }),
                }),
            } as never)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    innerJoin: vi.fn().mockReturnValue({
                        where: vi.fn().mockResolvedValue([
                            { courseId: 'course-1', courseTitle: 'Course 1', courseSlug: 'course-1', courseStatus: 'published' },
                        ]),
                    }),
                }),
            } as never)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    where: vi.fn().mockResolvedValue([]),
                }),
            } as never)
            .mockReturnValueOnce({
                from: vi.fn().mockReturnValue({
                    where: vi.fn().mockReturnValue({
                        groupBy: vi.fn().mockResolvedValue([{ courseId: 'course-1', lessonCount: 3 }]),
                    }),
                }),
            } as never);

        const res = await callBundleEnroll({ bundleId: 'bundle-free' });
        expect(res.status).toBe(201);
        const body = await res.json();
        expect(body).toMatchObject({ totalEnrolled: 1, totalSkipped: 0 });
    });

    it('should reject negative bundle price as non-free (402 defense-in-depth)', async () => {
        vi.mocked(db.select).mockReturnValueOnce({
            from: vi.fn().mockReturnValue({
                where: vi.fn().mockReturnValue({
                    limit: vi.fn().mockResolvedValue([{ id: 'bundle-neg', title: 'Negative Bundle', status: 'published', price: '-50.00' }]),
                }),
            }),
        } as never);

        const res = await callBundleEnroll({ bundleId: 'bundle-neg' });
        expect(res.status).toBe(402);
    });

    it('should return 429 when rate limited', async () => {
        mockedAuthRateLimit.mockResolvedValueOnce({ success: false, remaining: 0, resetTime: Date.now() + 60000 });
        const res = await callBundleEnroll({ bundleId: 'bundle-1' });
        expect(res.status).toBe(429);
    });

    it('should fail closed with 503 when durable rate limiting is unavailable', async () => {
        mockedAuthRateLimit.mockRejectedValueOnce(new Error('Auth rate limiter unavailable'));
        const res = await callBundleEnroll({ bundleId: 'bundle-1' });
        expect(res.status).toBe(503);
    });
});
