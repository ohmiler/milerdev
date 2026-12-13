import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    requireAdmin: vi.fn(),
    hash: vi.fn(),
    logAudit: vi.fn(),
    selectLimit: vi.fn(),
    updateSet: null as Record<string, unknown> | null,
    affectedRows: 1,
    deleteCalled: false,
    batchCalled: false,
    batchError: null as Error | null,
}));

vi.mock('@/lib/auth/helpers', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/auth/password-storage', () => ({ hashNewPassword: mocks.hash }));
vi.mock('@/lib/auditLog', () => ({ logAudit: mocks.logAudit }));
vi.mock('@/lib/error-handler', () => ({ logError: vi.fn() }));
vi.mock('@/lib/db', () => ({
    db: {
        select: vi.fn().mockReturnValue({
            from: vi.fn().mockReturnValue({
                where: vi.fn().mockReturnValue({
                    limit: mocks.selectLimit,
                }),
            }),
        }),
        update: vi.fn().mockReturnValue({
            set: vi.fn().mockImplementation((values: Record<string, unknown>) => {
                mocks.updateSet = values;
                return {
                    where: vi.fn().mockImplementation(() => Promise.resolve([{ affectedRows: mocks.affectedRows }])),
                };
            }),
        }),
        delete: vi.fn().mockReturnValue({
            where: vi.fn().mockImplementation(() => {
                mocks.deleteCalled = true;
                return Promise.resolve([{ affectedRows: 1 }]);
            }),
        }),
        batch: vi.fn().mockImplementation(async (queries: Promise<unknown>[]) => {
            mocks.batchCalled = true;
            if (mocks.batchError) {
                throw mocks.batchError;
            }
            return Promise.all(queries);
        }),
    },
}));

describe('Admin user password reset lifecycle contract', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.updateSet = null;
        mocks.affectedRows = 1;
        mocks.deleteCalled = false;
        mocks.batchCalled = false;
        mocks.batchError = null;
        mocks.requireAdmin.mockResolvedValue({
            session: {
                user: { id: 'admin-a', role: 'admin' },
                expires: '2026-07-25T00:00:00.000Z',
            },
        });
        mocks.selectLimit.mockResolvedValue([{
            id: 'student-a',
            role: 'student',
            email: 'student@example.test',
            deactivatedAt: new Date('2026-07-24T00:00:00.000Z'),
        }]);
        mocks.hash.mockResolvedValue('hashed-password');
    });

    it('revokes prior sessions without reactivating an inactive target or auditing PII', async () => {
        const route = await import('@/app/api/admin/users/[id]/reset-password/route');
        const response = await route.POST(
            new Request('http://localhost/api/admin/users/student-a/reset-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ newPassword: 'NewPassphrase123!' }),
            }),
            { params: Promise.resolve({ id: 'student-a' }) },
        );

        expect(response.status).toBe(200);
        expect(mocks.updateSet).toMatchObject({
            passwordHash: 'hashed-password',
            resetToken: null,
            resetExpires: null,
        });
        expect(mocks.updateSet).toHaveProperty('sessionVersion');
        expect(mocks.updateSet).not.toHaveProperty('deactivatedAt');
        expect(mocks.batchCalled).toBe(true);
        expect(mocks.deleteCalled).toBe(true);
        expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
            entityId: 'student-a',
            newValue: expect.not.stringContaining('student@example.test'),
        }));
    });

    it('allows resetting an instructor account password', async () => {
        mocks.selectLimit.mockResolvedValue([{
            id: 'instructor-a',
            role: 'instructor',
            deactivatedAt: null,
        }]);
        const route = await import('@/app/api/admin/users/[id]/reset-password/route');
        const response = await route.POST(
            new Request('http://localhost/api/admin/users/instructor-a/reset-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ newPassword: 'NewPassphrase123!' }),
            }),
            { params: Promise.resolve({ id: 'instructor-a' }) },
        );

        expect(response.status).toBe(200);
        expect(mocks.updateSet).toMatchObject({
            passwordHash: 'hashed-password',
            resetToken: null,
            resetExpires: null,
        });
    });

    it('blocks self password reset with 400 SELF_ACTION before touching the database or hashing', async () => {
        const route = await import('@/app/api/admin/users/[id]/reset-password/route');
        const response = await route.POST(
            new Request('http://localhost/api/admin/users/admin-a/reset-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ newPassword: 'NewPassphrase123!' }),
            }),
            { params: Promise.resolve({ id: 'admin-a' }) },
        );

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toEqual({
            error: 'ไม่สามารถรีเซ็ตรหัสผ่านบัญชีตัวเองจากหน้านี้ได้ กรุณาใช้หน้าเปลี่ยนรหัสผ่านในโปรไฟล์',
            code: 'SELF_ACTION',
        });
        expect(mocks.selectLimit).not.toHaveBeenCalled();
        expect(mocks.hash).not.toHaveBeenCalled();
        expect(mocks.updateSet).toBeNull();
        expect(mocks.logAudit).not.toHaveBeenCalled();
    });

    it.each([null, new Date('2026-07-24T00:00:00.000Z')])(
        'blocks peer admin password reset with 403 regardless of deactivation state (%s)',
        async (deactivatedAt) => {
            mocks.selectLimit.mockResolvedValue([{
                id: 'admin-b',
                role: 'admin',
                deactivatedAt,
            }]);
            const route = await import('@/app/api/admin/users/[id]/reset-password/route');
            const response = await route.POST(
                new Request('http://localhost/api/admin/users/admin-b/reset-password', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ newPassword: 'NewPassphrase123!' }),
                }),
                { params: Promise.resolve({ id: 'admin-b' }) },
            );

            expect(response.status).toBe(403);
            await expect(response.json()).resolves.toEqual({
                error: 'ไม่อนุญาตให้รีเซ็ตรหัสผ่านของบัญชีผู้ดูแลระบบอื่นโดยตรง กรุณาให้เจ้าตัวใช้ระบบกู้รหัสผ่านทางอีเมล',
            });
            expect(mocks.hash).not.toHaveBeenCalled();
            expect(mocks.updateSet).toBeNull();
            expect(mocks.logAudit).not.toHaveBeenCalled();
        },
    );

    it('rejects malformed JSON bodies with 400', async () => {
        const route = await import('@/app/api/admin/users/[id]/reset-password/route');
        const response = await route.POST(
            new Request('http://localhost/api/admin/users/student-a/reset-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: '{',
            }),
            { params: Promise.resolve({ id: 'student-a' }) },
        );

        expect(response.status).toBe(400);
        expect(mocks.selectLimit).not.toHaveBeenCalled();
        expect(mocks.hash).not.toHaveBeenCalled();
    });

    it('returns 409 if the conditional update affects 0 rows (e.g. concurrent role promotion)', async () => {
        mocks.affectedRows = 0;
        const route = await import('@/app/api/admin/users/[id]/reset-password/route');
        const response = await route.POST(
            new Request('http://localhost/api/admin/users/student-a/reset-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ newPassword: 'NewPassphrase123!' }),
            }),
            { params: Promise.resolve({ id: 'student-a' }) },
        );

        expect(response.status).toBe(409);
        expect(mocks.logAudit).not.toHaveBeenCalled();
    });
});
