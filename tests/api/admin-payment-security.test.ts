import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  selectResults: [] as unknown[],
  selectQueue: [] as unknown[][],
  transactionSelectResults: [] as unknown[][],
  transactionAffectedRows: 1,
  batchAffectedRows: 1,
  transactionUpdateSetCalls: [] as Array<Record<string, unknown>>,
  transactionInsertValues: [] as Array<Record<string, unknown>>,
  batchInsertSelects: [] as unknown[],
  batchDeleteWhereCalls: [] as unknown[],
  transactionUpdateError: null as Error | null,
  peerLockCalled: false,
}));

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  requireAdmin: vi.fn(),
  dbUpdate: vi.fn(),
  dbDelete: vi.fn(),
  dbBatch: vi.fn(),
  transactionDelete: vi.fn(),
  transaction: vi.fn(),
  logAudit: vi.fn(),
  getAuditContext: vi.fn(),
  sendEnrollmentEmail: vi.fn(),
  sendPaymentConfirmation: vi.fn(),
}));

function flattenSqlValues(node: unknown, out: unknown[] = []): unknown[] {
  if (!node || typeof node !== 'object') return out;
  const chunks = (node as { queryChunks?: unknown[] }).queryChunks;
  if (!Array.isArray(chunks)) return out;
  for (const chunk of chunks) {
    if (chunk && typeof chunk === 'object' && 'queryChunks' in chunk) {
      flattenSqlValues(chunk, out);
    } else if (chunk && typeof chunk === 'object' && 'value' in chunk) {
      // StringChunk — skip literal SQL text
    } else {
      out.push(chunk);
    }
  }
  return out;
}

function selectChain() {
  const results = state.selectQueue.length > 0 ? state.selectQueue.shift()! : state.selectResults;
  const whereResult = Object.assign(Promise.resolve(results), {
    limit: vi.fn().mockImplementation(() => Promise.resolve(results)),
  });
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue(whereResult),
      innerJoin: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(results),
      }),
    }),
  };
}

function transactionSelectChain() {
  const results = state.transactionSelectResults.shift() ?? state.selectResults;
  const whereResult = Promise.resolve(results);
  const forMock = vi.fn(() => {
    state.peerLockCalled = true;
    return Promise.resolve(results);
  });
  (whereResult as unknown as {
    limit: ReturnType<typeof vi.fn>;
    orderBy: ReturnType<typeof vi.fn>;
    for: ReturnType<typeof vi.fn>;
  }).limit = vi.fn().mockResolvedValue(results);
  (whereResult as unknown as {
    orderBy: ReturnType<typeof vi.fn>;
  }).orderBy = vi.fn(() => {
    state.peerLockCalled = true;
    return Object.assign(Promise.resolve(results), { for: forMock });
  });
  (whereResult as unknown as {
    for: ReturnType<typeof vi.fn>;
  }).for = forMock;
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue(whereResult),
      innerJoin: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(results),
      }),
    }),
  };
}

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/auth/helpers', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/auditLog', () => ({
  logAudit: mocks.logAudit,
  getAuditContext: mocks.getAuditContext,
  createAuditLogValues: (
    params: Record<string, unknown>,
    context: { ipAddress: string | null; userAgent: string | null },
  ) => ({
    id: 'test-audit-id',
    entityId: null,
    oldValue: null,
    newValue: null,
    ...params,
    ipAddress: context.ipAddress,
    userAgent: context.userAgent,
  }),
}));
vi.mock('@/lib/notifications/email', () => ({
  sendEnrollmentEmail: mocks.sendEnrollmentEmail,
  sendPaymentConfirmation: mocks.sendPaymentConfirmation,
}));
vi.mock('@paralleldrive/cuid2', () => ({ createId: vi.fn(() => 'test-id') }));

vi.mock('@/lib/db', () => ({
  db: {
    select: vi.fn(() => selectChain()),
    update: mocks.dbUpdate.mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockImplementation(() => Promise.resolve([{ affectedRows: state.batchAffectedRows }])),
      }),
    }),
    delete: mocks.dbDelete.mockReturnValue({
      where: vi.fn().mockImplementation((condition: unknown) => {
        state.batchDeleteWhereCalls.push(condition);
        return Promise.resolve([{ affectedRows: 1 }]);
      }),
    }),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockResolvedValue(undefined),
      select: vi.fn().mockImplementation((selectSql: unknown) => {
        state.batchInsertSelects.push(selectSql);
        return Promise.resolve([{ affectedRows: 1 }]);
      }),
    }),
    batch: mocks.dbBatch.mockImplementation(async (queries: Promise<unknown>[]) => Promise.all(queries)),
    query: {
      enrollments: { findFirst: vi.fn().mockResolvedValue({ id: 'existing-enrollment' }) },
    },
    transaction: mocks.transaction.mockImplementation(async (callback) => callback({
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockImplementation((data: Record<string, unknown>) => {
          state.transactionUpdateSetCalls.push(data);
          return {
            where: vi.fn().mockImplementation(() => (
              state.transactionUpdateError
                ? Promise.reject(state.transactionUpdateError)
                : Promise.resolve([{ affectedRows: state.transactionAffectedRows }])
            )),
          };
        }),
      }),
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockImplementation((value: Record<string, unknown>) => {
          state.transactionInsertValues.push(value);
          return Object.assign(Promise.resolve([{ affectedRows: 1 }]), {
            onConflictDoNothing: vi.fn().mockResolvedValue([{ affectedRows: 1 }]),
          });
        }),
        select: vi.fn().mockImplementation((selectSql: Record<string, unknown>) => {
          state.transactionInsertValues.push(selectSql);
          return Object.assign(Promise.resolve([{ affectedRows: 1 }]), {
            onConflictDoNothing: vi.fn().mockResolvedValue([{ affectedRows: 1 }]),
          });
        }),
      }),
      delete: mocks.transactionDelete.mockReturnValue({ where: vi.fn().mockResolvedValue([{ affectedRows: 0 }]) }),
      batch: vi.fn().mockImplementation(async (queries: Promise<unknown>[]) => Promise.all(queries)),
      select: vi.fn(() => transactionSelectChain()),
      query: {
        enrollments: { findFirst: vi.fn().mockResolvedValue({ id: 'existing-enrollment' }) },
      },
    })),
  },
}));

const adminSession = {
  user: { id: 'admin-1', role: 'admin', name: 'Admin', email: 'admin@example.com' },
  expires: new Date(Date.now() + 86_400_000).toISOString(),
};

const promptPayPayment = {
  id: 'pay-1',
  userId: 'user-1',
  courseId: 'course-1',
  bundleId: null,
  amount: '990.00',
  currency: 'THB',
  method: 'promptpay',
  status: 'verifying',
  retryCount: 0,
};

describe('admin payment mutation boundaries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.selectResults = [promptPayPayment];
    state.selectQueue = [];
    state.transactionSelectResults = [];
    state.transactionAffectedRows = 1;
    state.batchAffectedRows = 1;
    state.transactionUpdateSetCalls = [];
    state.transactionInsertValues = [];
    state.batchInsertSelects = [];
    state.batchDeleteWhereCalls = [];
    state.transactionUpdateError = null;
    state.peerLockCalled = false;
    mocks.auth.mockResolvedValue(adminSession);
    mocks.requireAdmin.mockResolvedValue({ session: adminSession });
    mocks.getAuditContext.mockResolvedValue({ ipAddress: '203.0.113.10', userAgent: 'AdminTest/1.0' });
    mocks.sendEnrollmentEmail.mockResolvedValue(undefined);
    mocks.sendPaymentConfirmation.mockResolvedValue(undefined);
  });

  it('does not default an empty reconciliation request to approval', async () => {
    const route = await import('@/app/api/admin/reconciliation/[paymentId]/retry/route');
    const request = new Request('http://localhost/api/admin/reconciliation/pay-1/retry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });

    const response = await route.POST(request, { params: Promise.resolve({ paymentId: 'pay-1' }) });

    expect(response.status).toBe(400);
    expect(mocks.dbUpdate).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('approves PromptPay only with an explicit reason and transactional entitlement', async () => {
    const route = await import('@/app/api/admin/reconciliation/[paymentId]/retry/route');
    const request = new Request('http://localhost/api/admin/reconciliation/pay-1/retry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approve', reason: 'verified against bank evidence' }),
    });

    const response = await route.POST(request, { params: Promise.resolve({ paymentId: 'pay-1' }) });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe('completed');
    expect(body.enrolled).toBe(1);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
  });

  it('emails the learner after approving a course payment', async () => {
    // Every select in this mock returns the same row, so it carries the payment, learner, and course fields.
    state.selectResults = [{
      ...promptPayPayment,
      email: 'learner@example.com',
      name: 'Learner',
      title: 'TypeScript Foundations',
      slug: 'typescript-foundations',
    }];
    const route = await import('@/app/api/admin/reconciliation/[paymentId]/retry/route');
    const request = new Request('http://localhost/api/admin/reconciliation/pay-1/retry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approve', reason: 'verified against bank evidence' }),
    });

    const response = await route.POST(request, { params: Promise.resolve({ paymentId: 'pay-1' }) });

    expect(response.status).toBe(200);
    await vi.waitFor(() => {
      expect(mocks.sendPaymentConfirmation).toHaveBeenCalledWith(expect.objectContaining({
        email: 'learner@example.com',
        courseName: 'TypeScript Foundations',
        amount: 990,
        paymentId: 'pay-1',
      }));
      expect(mocks.sendEnrollmentEmail).toHaveBeenCalledWith(expect.objectContaining({
        email: 'learner@example.com',
        courseSlug: 'typescript-foundations',
      }));
    });
  });

  it('approves a pending PromptPay payment with an explicit reason and transactional entitlement', async () => {
    state.selectResults = [{ ...promptPayPayment, status: 'pending' }];
    const route = await import('@/app/api/admin/reconciliation/[paymentId]/retry/route');
    const request = new Request('http://localhost/api/admin/reconciliation/pay-1/retry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approve', reason: 'verified against bank transfer statement' }),
    });

    const response = await route.POST(request, { params: Promise.resolve({ paymentId: 'pay-1' }) });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe('completed');
    expect(body.enrolled).toBe(1);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
  });

  it('rejects a pending PromptPay payment into failed status with audit trail', async () => {
    state.selectResults = [{ ...promptPayPayment, status: 'pending' }];
    const route = await import('@/app/api/admin/reconciliation/[paymentId]/retry/route');
    const request = new Request('http://localhost/api/admin/reconciliation/pay-1/retry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reject', reason: 'no matching transfer received' }),
    });

    const response = await route.POST(request, { params: Promise.resolve({ paymentId: 'pay-1' }) });

    expect(response.status).toBe(200);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
  });

  it('records an explicit PromptPay rejection in the mutation transaction', async () => {
    const route = await import('@/app/api/admin/reconciliation/[paymentId]/retry/route');
    const request = new Request('http://localhost/api/admin/reconciliation/pay-1/retry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reject', reason: 'bank reference did not match' }),
    });

    const response = await route.POST(request, { params: Promise.resolve({ paymentId: 'pay-1' }) });

    expect(response.status).toBe(200);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
  });

  it('requires a reason for bulk reconciliation mutations', async () => {
    const route = await import('@/app/api/admin/reconciliation/route');
    const request = new Request('http://localhost/api/admin/reconciliation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark_failed', paymentIds: ['pay-1'] }),
    });

    const response = await route.POST(request);

    expect(response.status).toBe(400);
    expect(mocks.dbUpdate).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('writes bulk reconciliation status and audit atomically in sorted paymentId order with audit context', async () => {
    state.batchAffectedRows = 2;
    const route = await import('@/app/api/admin/reconciliation/route');
    const request = new Request('http://localhost/api/admin/reconciliation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'mark_failed',
        paymentIds: ['pay-2', 'pay-1', 'pay-2'],
        reason: 'batch review found no matching evidence',
      }),
    });

    const response = await route.POST(request);

    expect(response.status).toBe(200);
    expect(mocks.dbBatch).toHaveBeenCalledTimes(1);
    expect(mocks.dbBatch.mock.calls[0]?.[0]).toHaveLength(2);
    expect(state.batchInsertSelects).toHaveLength(1);
    const auditParams = flattenSqlValues(state.batchInsertSelects[0]);
    const payloadJson = auditParams.find((value) => typeof value === 'string' && value.startsWith('[{"id"')) as string;
    expect(JSON.parse(payloadJson).map((row: { entityId: string }) => row.entityId)).toEqual(['pay-1', 'pay-2']);
    expect(auditParams).toContain('203.0.113.10');
    expect(auditParams).toContain('AdminTest/1.0');
  });

  it('returns 409 when atomic bulk reconciliation rejects a partial conflict', async () => {
    state.batchAffectedRows = 0;
    const route = await import('@/app/api/admin/reconciliation/route');
    const request = new Request('http://localhost/api/admin/reconciliation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'mark_failed',
        paymentIds: ['pay-1', 'pay-2'],
        reason: 'batch review found no matching evidence',
      }),
    });

    const response = await route.POST(request);

    expect(response.status).toBe(409);
    expect(mocks.dbBatch).toHaveBeenCalledTimes(1);
  });

  it('does not allow hard deletion of an individual payment record', async () => {
    const route = await import('@/app/api/admin/payments/[id]/route');

    const response = await route.DELETE();

    expect(response.status).toBe(405);
    expect(mocks.dbDelete).not.toHaveBeenCalled();
  });

  it('does not allow an admin to manually complete a Stripe payment', async () => {
    state.selectResults = [{ ...promptPayPayment, method: 'stripe', status: 'pending' }];
    const route = await import('@/app/api/admin/payments/[id]/route');
    const request = new Request('http://localhost/api/admin/payments/pay-1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'completed', reason: 'manual override attempt' }),
    });

    const response = await route.PUT(request, { params: Promise.resolve({ id: 'pay-1' }) });

    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('treats refunded payments as terminal during manual completion', async () => {
    state.selectResults = [{ ...promptPayPayment, status: 'refunded' }];
    const route = await import('@/app/api/admin/payments/[id]/route');
    const request = new Request('http://localhost/api/admin/payments/pay-1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'completed', reason: 'attempted reactivation' }),
    });

    const response = await route.PUT(request, { params: Promise.resolve({ id: 'pay-1' }) });

    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('refunds completed payment, guards enrollment deletion with peer-entitlement SQL, and logs audit in one atomic batch', async () => {
    state.selectQueue = [
      [{ ...promptPayPayment, status: 'completed' }],
      // recorded payment_course_grants lookup (empty -> falls back to payment.courseId)
      [],
    ];
    const route = await import('@/app/api/admin/payments/[id]/route');
    const request = new Request('http://localhost/api/admin/payments/pay-1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'refunded', reason: 'customer refund confirmed' }),
    });

    const response = await route.PUT(request, { params: Promise.resolve({ id: 'pay-1' }) });

    expect(response.status).toBe(200);
    expect(mocks.dbBatch).toHaveBeenCalledTimes(1);
    // 1 payment update + 1 guarded enrollment delete + 1 guarded audit insert
    expect(mocks.dbBatch.mock.calls[0]?.[0]).toHaveLength(3);
    expect(mocks.dbDelete).toHaveBeenCalledTimes(1);
    expect(state.batchInsertSelects).toHaveLength(1);
  });

  it('returns 409 when the atomic refund batch loses a status race', async () => {
    state.selectQueue = [
      [{ ...promptPayPayment, status: 'completed' }],
      [],
    ];
    state.batchAffectedRows = 0;
    const route = await import('@/app/api/admin/payments/[id]/route');
    const request = new Request('http://localhost/api/admin/payments/pay-1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'refunded', reason: 'customer refund confirmed' }),
    });

    const response = await route.PUT(request, { params: Promise.resolve({ id: 'pay-1' }) });

    expect(response.status).toBe(409);
    expect(mocks.dbBatch).toHaveBeenCalledTimes(1);
  });

  it('persists optional trimmed promptpayTransRef when manually completing a non-Stripe payment', async () => {
    state.selectResults = [{ ...promptPayPayment, method: 'bank_transfer', status: 'pending' }];
    const route = await import('@/app/api/admin/payments/[id]/route');
    const request = new Request('http://localhost/api/admin/payments/pay-1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'completed',
        reason: 'verified bank transfer statement',
        promptpayTransRef: '  REF-BANK-001  ',
      }),
    });

    const response = await route.PUT(request, { params: Promise.resolve({ id: 'pay-1' }) });

    expect(response.status).toBe(200);
    expect(state.transactionUpdateSetCalls[0]).toMatchObject({
      status: 'completed',
      promptpayTransRef: 'REF-BANK-001',
    });
  });

  it('returns 409 DUPLICATE_SLIP_REFERENCE when manual completion hits a duplicate promptpayTransRef', async () => {
    state.selectResults = [{ ...promptPayPayment, status: 'verifying' }];
    state.transactionUpdateError = new Error('ER_DUP_ENTRY: Duplicate entry for uq_payments_promptpay_trans_ref');
    const route = await import('@/app/api/admin/payments/[id]/route');
    const request = new Request('http://localhost/api/admin/payments/pay-1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'completed',
        reason: 'verified slip against bank statement',
        promptpayTransRef: 'REF-ALREADY-USED',
      }),
    });

    const response = await route.PUT(request, { params: Promise.resolve({ id: 'pay-1' }) });
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toEqual({ error: 'DUPLICATE_SLIP_REFERENCE' });
  });

  it('rejects promptpayTransRef on non-completed transitions, Stripe payments, or empty values', async () => {
    const route = await import('@/app/api/admin/payments/[id]/route');

    // Non-completed status with promptpayTransRef
    state.selectResults = [{ ...promptPayPayment, status: 'verifying' }];
    const failedRes = await route.PUT(
      new Request('http://localhost/api/admin/payments/pay-1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'failed',
          reason: 'invalid slip rejected',
          promptpayTransRef: 'REF-123',
        }),
      }),
      { params: Promise.resolve({ id: 'pay-1' }) },
    );
    expect(failedRes.status).toBe(400);

    // Whitespace-only promptpayTransRef
    const blankRes = await route.PUT(
      new Request('http://localhost/api/admin/payments/pay-1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'completed',
          reason: 'verified bank statement',
          promptpayTransRef: '   ',
        }),
      }),
      { params: Promise.resolve({ id: 'pay-1' }) },
    );
    expect(blankRes.status).toBe(400);

    // Stripe payment with promptpayTransRef
    state.selectResults = [{ ...promptPayPayment, method: 'stripe', status: 'pending' }];
    const stripeRes = await route.PUT(
      new Request('http://localhost/api/admin/payments/pay-1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'completed',
          reason: 'manual stripe attempt',
          promptpayTransRef: 'REF-123',
        }),
      }),
      { params: Promise.resolve({ id: 'pay-1' }) },
    );
    expect(stripeRes.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
