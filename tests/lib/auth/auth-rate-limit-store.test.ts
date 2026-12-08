import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
    const returning = vi.fn();
    const onConflictDoUpdate = vi.fn().mockReturnValue({ returning });
    const values = vi.fn().mockReturnValue({ onConflictDoUpdate });
    const insert = vi.fn().mockReturnValue({ values });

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
        insert,
        onConflictDoUpdate,
        returning,
        topLevelSelect,
        values,
    };
});

vi.mock('@/lib/db', () => ({
    db: {
        insert: mocks.insert,
        select: mocks.topLevelSelect,
        delete: mocks.deleteFn,
    },
}));

import {
    cleanupExpiredRateLimitBuckets,
    consumeRateLimitBucket,
} from '@/lib/auth/rate-limit-store';

describe('SQLite/D1 auth rate-limit store', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.returning.mockResolvedValue([{
            count: 2,
            resetAt: new Date(1_800_000_000_000),
        }]);
    });

    it('atomically upserts and returns the bucket count and resetTime in one statement', async () => {
        const result = await consumeRateLimitBucket({
            keyHash: 'a'.repeat(64),
            windowMs: 60_000,
        });

        expect(result).toEqual({ count: 2, resetTime: 1_800_000_000_000 });
        expect(mocks.insert).toHaveBeenCalledOnce();
        expect(mocks.onConflictDoUpdate).toHaveBeenCalledOnce();
        expect(mocks.returning).toHaveBeenCalledOnce();
    });

    it('fails closed when the returning row is empty', async () => {
        mocks.returning.mockResolvedValue([]);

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
