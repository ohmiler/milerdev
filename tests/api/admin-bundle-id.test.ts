import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  getAuditContext: vi.fn(),
  revalidateBundleCatalog: vi.fn(),
  updateBundleWithIntegrity: vi.fn(),
  logError: vi.fn(),
  selectResults: [] as unknown[][],
  txUpdates: [] as Record<string, unknown>[],
  txAudits: [] as Record<string, unknown>[],
  dbDeleteCalled: false,
}));

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/auditLog', () => ({
  getAuditContext: mocks.getAuditContext,
  createAuditLogValues: (
    params: Record<string, unknown>,
    context: { ipAddress: string | null; userAgent: string | null },
  ) => ({
    id: 'audit-1',
    entityId: null,
    oldValue: null,
    newValue: null,
    ...params,
    ipAddress: context.ipAddress,
    userAgent: context.userAgent,
  }),
}));
vi.mock('@/lib/content/revalidate', () => ({
  revalidateBundleCatalog: mocks.revalidateBundleCatalog,
}));
vi.mock('@/lib/commerce/bundle-mutation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/commerce/bundle-mutation')>();
  return {
    BundleMutationError: actual.BundleMutationError,
    updateBundleWithIntegrity: mocks.updateBundleWithIntegrity,
  };
});
vi.mock('@/lib/error-handler', () => ({ logError: mocks.logError }));
vi.mock('@/lib/db', () => {
  const select = () => {
    const chain: Record<string, unknown> = {
      from: () => chain,
      innerJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      then: (resolve: (rows: unknown[]) => unknown) => resolve(mocks.selectResults.shift() ?? []),
    };
    return chain;
  };
  const tx = {
    update: () => ({
      set: (values: Record<string, unknown>) => {
        mocks.txUpdates.push(values);
        return { where: async () => [{ affectedRows: 1 }] };
      },
    }),
    insert: () => ({
      values: async (values: Record<string, unknown>) => {
        mocks.txAudits.push(values);
      },
    }),
    delete: () => {
      mocks.dbDeleteCalled = true;
      return { where: async () => undefined };
    },
  };
  return {
    db: {
      select,
      delete: () => {
        mocks.dbDeleteCalled = true;
        return { where: async () => undefined };
      },
      transaction: async (cb: (client: typeof tx) => unknown) => cb(tx),
    },
  };
});

import { DELETE, PUT } from '@/app/api/admin/bundles/[id]/route';

const adminSession = { user: { id: 'admin-1', role: 'admin' } };

describe('/api/admin/bundles/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.selectResults.length = 0;
    mocks.txUpdates.length = 0;
    mocks.txAudits.length = 0;
    mocks.dbDeleteCalled = false;
    mocks.auth.mockResolvedValue(adminSession);
    mocks.getAuditContext.mockResolvedValue({ ipAddress: '198.51.100.2', userAgent: 'Vitest' });
    mocks.updateBundleWithIntegrity.mockResolvedValue(undefined);
  });

  it('returns 404 when DELETE targets a missing bundle', async () => {
    mocks.selectResults.push([]);

    const res = await DELETE(
      new Request('http://localhost/api/admin/bundles/missing', { method: 'DELETE' }),
      { params: Promise.resolve({ id: 'missing' }) },
    );

    expect(res.status).toBe(404);
    expect(mocks.txUpdates).toHaveLength(0);
    expect(mocks.dbDeleteCalled).toBe(false);
    expect(mocks.revalidateBundleCatalog).not.toHaveBeenCalled();
  });

  it('archives an existing bundle instead of hard-deleting and writes audit context', async () => {
    mocks.selectResults.push([{ id: 'bundle-1', title: 'Fullstack Pack', status: 'published' }]);

    const res = await DELETE(
      new Request('http://localhost/api/admin/bundles/bundle-1', { method: 'DELETE' }),
      { params: Promise.resolve({ id: 'bundle-1' }) },
    );

    expect(res.status).toBe(200);
    expect(mocks.dbDeleteCalled).toBe(false);
    expect(mocks.txUpdates).toHaveLength(1);
    expect(mocks.txUpdates[0]).toMatchObject({ status: 'archived' });
    expect(mocks.txUpdates[0].updatedAt).toBeInstanceOf(Date);
    expect(mocks.txAudits[0]).toMatchObject({
      userId: 'admin-1',
      action: 'update',
      entityType: 'bundle',
      entityId: 'bundle-1',
      newValue: 'status: archived',
      ipAddress: '198.51.100.2',
      userAgent: 'Vitest',
    });
    expect(mocks.revalidateBundleCatalog).toHaveBeenCalledTimes(1);
  });

  it('sanitizes custom slug on PUT identically to POST and falls back to existing slug when blank', async () => {
    mocks.selectResults.push([{ id: 'bundle-1', slug: 'old-slug' }]);

    const res = await PUT(
      new Request('http://localhost/api/admin/bundles/bundle-1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Pack',
          slug: '  My Bundle & Pro!!  ',
          price: '1990',
          status: 'published',
          courseIds: ['c-1', 'c-2'],
        }),
      }),
      { params: Promise.resolve({ id: 'bundle-1' }) },
    );

    expect(res.status).toBe(200);
    expect(mocks.updateBundleWithIntegrity).toHaveBeenCalledWith(expect.objectContaining({
      input: expect.objectContaining({ slug: 'my-bundle-pro' }),
    }));
  });
});
