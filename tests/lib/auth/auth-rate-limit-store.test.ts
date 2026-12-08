import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MySqlDialect } from 'drizzle-orm/mysql-core';
import type { SQL } from 'drizzle-orm';

const mocks = vi.hoisted(() => {
    const onDuplicateKeyUpdate = vi.fn().mockResolvedValue(undefined);
    const values = vi.fn().mockReturnValue({ onDuplicateKeyUpdate });
    const insert = vi.fn().mockReturnValue({ values });
    const forUpdate = vi.fn();
    const where = vi.fn().mockReturnValue({ for: forUpdate });
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    const transaction = vi.fn(async (callback: (transaction: unknown) => unknown) =>
        callback({ insert, select })
    );
    const cleanupLimit = vi.fn().mockResolvedValue([]);
    const deleteWhere = vi.fn().mockResolvedValue(undefined);
    const deleteFn = vi.fn().mockReturnValue({ where: deleteWhere });
    const topLevelSelect = vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
                limit: cleanupLimit,
            }),
        }),
    });

    return {
        cleanupLimit,
        deleteFn,
        deleteWhere,
        forUpdate,
        from,
        insert,
        onDuplicateKeyUpdate,
        select,
        topLevelSelect,
        transaction,
        values,
        where,
    };
});

vi.mock('@/lib/db', () => ({
    db: {
        select: mocks.topLevelSelect,
        delete: mocks.deleteFn,
        transaction: mocks.transaction,
    },
}));

import {
    cleanupExpiredRateLimitBuckets,
    consumeRateLimitBucket,
} from '@/lib/auth/rate-limit-store';

describe('MySQL auth rate-limit store', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.forUpdate.mockResolvedValue([{
            count: 2,
            resetTime: '1800000000000',
        }]);
    });

    it('updates and reads the exact bucket inside one locking transaction using UTC-invariant resetTime SQL', async () => {
        const result = await consumeRateLimitBucket({
            keyHash: 'a'.repeat(64),
            windowMs: 60_000,
        });

        expect(result).toEqual({ count: 2, resetTime: 1_800_000_000_000 });
        expect(mocks.transaction).toHaveBeenCalledOnce();
        expect(mocks.insert).toHaveBeenCalledOnce();
        expect(mocks.onDuplicateKeyUpdate).toHaveBeenCalledOnce();
        expect(mocks.forUpdate).toHaveBeenCalledWith('update');

        const selectedFields = mocks.select.mock.calls[0]?.[0] as { resetTime: SQL };
        const renderedSql = new MySqlDialect().sqlToQuery(selectedFields.resetTime).sql;
        expect(renderedSql).toContain("TIMESTAMPDIFF(MICROSECOND, '1970-01-01 00:00:00'");
        expect(renderedSql).toContain('/ 1000');
        expect(renderedSql).not.toContain('UNIX_TIMESTAMP');
    });

    it('fails closed when the locked row cannot be read', async () => {
        mocks.forUpdate.mockResolvedValue([]);

        await expect(consumeRateLimitBucket({
            keyHash: 'b'.repeat(64),
            windowMs: 60_000,
        })).rejects.toThrow('Rate limit bucket missing after atomic update');
    });

    it('bounds cleanup frequency within a process', async () => {
        mocks.cleanupLimit.mockResolvedValueOnce([{ keyHash: 'expired-key' }]);
        await cleanupExpiredRateLimitBuckets();
        await cleanupExpiredRateLimitBuckets();

        expect(mocks.cleanupLimit).toHaveBeenCalledTimes(1);
        expect(mocks.deleteWhere).toHaveBeenCalledTimes(1);
    });
});
