import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Admin certificate record changes: revoke, restore, and delete (/api/admin/certificates/[id]),
 * plus input validation before manual issuance (/api/admin/certificates). Issuance itself is
 * covered on real MySQL in tests/integration/admin-grants.mysql.ts.
 */

const mocks = vi.hoisted(() => ({
    requireAdmin: vi.fn(),
    logAudit: vi.fn(),
    issueCertificate: vi.fn(),
    found: [] as unknown[],
    selectQueue: [] as unknown[][],
    lastLimit: null as number | null,
    lastOffset: null as number | null,
    updates: [] as Array<Record<string, unknown>>,
    deletes: 0,
}));

vi.mock('@/lib/auth/helpers', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/auditLog', () => ({ logAudit: mocks.logAudit }));
vi.mock('@/lib/error-handler', () => ({ logError: vi.fn() }));
vi.mock('@/lib/certificates/issuance', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/lib/certificates/issuance')>();
    return { ...actual, issueCertificate: mocks.issueCertificate };
});
vi.mock('@/lib/db', () => ({
    db: {
        select: () => {
            const chain: Record<string, unknown> = {
                from: () => chain,
                leftJoin: () => chain,
                where: () => chain,
                orderBy: () => chain,
                limit: (value: number) => {
                    mocks.lastLimit = value;
                    return chain;
                },
                offset: (value: number) => {
                    mocks.lastOffset = value;
                    return chain;
                },
                then: (resolve: (rows: unknown[]) => unknown) => {
                    const next = mocks.selectQueue.length > 0 ? mocks.selectQueue.shift()! : mocks.found;
                    return resolve(next);
                },
            };
            return chain;
        },
        update: () => ({
            set: (values: Record<string, unknown>) => ({
                where: async () => { mocks.updates.push(values); },
            }),
        }),
        delete: () => ({ where: async () => { mocks.deletes++; } }),
    },
}));

import { GET, POST } from '@/app/api/admin/certificates/route';
import { DELETE, PUT } from '@/app/api/admin/certificates/[id]/route';

const params = { params: Promise.resolve({ id: 'cert-1' }) };
const put = (body: unknown) => PUT(new Request('http://localhost/api/admin/certificates/cert-1', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
}), params);

describe('admin certificate records', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.found = [{ id: 'cert-1', revokedAt: null }];
        mocks.selectQueue = [];
        mocks.lastLimit = null;
        mocks.lastOffset = null;
        mocks.updates = [];
        mocks.deletes = 0;
        mocks.requireAdmin.mockResolvedValue({ session: { user: { id: 'admin-a', role: 'admin' } } });
    });

    it('lists certificates with default bounded pagination (page 1, limit 50) and returns pagination metadata', async () => {
        mocks.selectQueue = [
            [{ id: 'cert-1', certificateCode: 'CERT-ABCD-2345' }],
            [{ count: 75 }],
        ];

        const res = await GET(new Request('http://localhost/api/admin/certificates?userId=user-1'));
        const body = await res.json();

        expect(res.status).toBe(200);
        expect(mocks.lastLimit).toBe(50);
        expect(mocks.lastOffset).toBe(0);
        expect(body.certificates).toHaveLength(1);
        expect(body.pagination).toEqual({ page: 1, limit: 50, total: 75, totalPages: 2 });
    });

    it('supports explicit page and limit up to 100 and rejects out-of-bounds query params', async () => {
        mocks.selectQueue = [[], [{ count: 0 }]];
        const okRes = await GET(new Request('http://localhost/api/admin/certificates?page=2&limit=100&status=active'));
        expect(okRes.status).toBe(200);
        expect(mocks.lastLimit).toBe(100);
        expect(mocks.lastOffset).toBe(100);

        for (const badQuery of ['?page=0', '?page=abc', '?limit=0', '?limit=101', '?status=deleted']) {
            const badRes = await GET(new Request(`http://localhost/api/admin/certificates${badQuery}`));
            expect(badRes.status).toBe(400);
        }
    });

    it('revokes with a reason and audits who did it', async () => {
        const res = await put({ action: 'revoke', reason: 'duplicate account' });

        expect(res.status).toBe(200);
        expect(mocks.updates).toEqual([{ revokedAt: expect.any(Date), revokedReason: 'duplicate account' }]);
        expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
            userId: 'admin-a', action: 'update', entityType: 'certificate', entityId: 'cert-1',
        }));
    });

    it('restores by clearing the revocation', async () => {
        const res = await put({ action: 'restore' });

        expect(res.status).toBe(200);
        expect(mocks.updates).toEqual([{ revokedAt: null, revokedReason: null }]);
        expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ newValue: 'restored' }));
    });

    it('changes nothing for an unknown action, malformed JSON, extra fields, or an unknown certificate', async () => {
        expect((await put({ action: 'reissue' })).status).toBe(400);
        expect((await put({ action: 'restore', reason: 'unexpected' })).status).toBe(400);
        expect((await put({ action: 'revoke', reason: 'x'.repeat(501) })).status).toBe(400);
        expect((await PUT(new Request('http://localhost/api/admin/certificates/cert-1', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: '{bad-json',
        }), params)).status).toBe(400);
        mocks.found = [];
        expect((await put({ action: 'revoke' })).status).toBe(404);

        expect(mocks.updates).toEqual([]);
        expect(mocks.logAudit).not.toHaveBeenCalled();
    });

    it('deletes an existing certificate and audits who did it', async () => {
        const res = await DELETE(new Request('http://localhost/api/admin/certificates/cert-1', { method: 'DELETE' }), params);

        expect(res.status).toBe(200);
        expect(mocks.deletes).toBe(1);
        expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
            userId: 'admin-a', action: 'delete', entityType: 'certificate', entityId: 'cert-1',
        }));
    });

    it('returns 404 without deleting or auditing when the certificate does not exist', async () => {
        mocks.found = [];

        const res = await DELETE(new Request('http://localhost/api/admin/certificates/cert-1', { method: 'DELETE' }), params);

        expect(res.status).toBe(404);
        expect(mocks.deletes).toBe(0);
        expect(mocks.logAudit).not.toHaveBeenCalled();
    });

    it('requires strict valid learner and course IDs before issuing', async () => {
        for (const body of [
            {},
            { userId: 'user-a' },
            { courseId: 'course-a' },
            { userId: '   ', courseId: 'course-a' },
            { userId: 'user-a', courseId: 'course-a', extra: true },
        ]) {
            const res = await POST(new Request('http://localhost/api/admin/certificates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            }));
            expect(res.status).toBe(400);
        }
        const badJson = await POST(new Request('http://localhost/api/admin/certificates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{bad-json',
        }));
        expect(badJson.status).toBe(400);
        expect(mocks.issueCertificate).not.toHaveBeenCalled();
    });
});
