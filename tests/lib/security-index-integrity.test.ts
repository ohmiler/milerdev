import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { getTableConfig } from 'drizzle-orm/sqlite-core';

import {
    certificates,
    payments,
    reviews,
    revokedSessions,
} from '@/lib/db/schema';
import {
    CERTIFICATE_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL,
    PAYMENT_STRIPE_ID_DUPLICATE_GROUP_COUNT_SQL,
    REVIEW_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL,
    countDuplicateSecurityIndexGroups,
    formatSecurityIndexPreflightReport,
    getSecurityIndexPreflightExitCode,
    runSecurityIndexDuplicatePreflight,
} from '@/lib/db/security-index-integrity';
import { runSecurityIndexPreflightCli } from '../../scripts/check-security-index-duplicates';

describe('security index duplicate preflight', () => {
    it('queries only non-null duplicate group counts without selecting row identifiers', async () => {
        const query = vi.fn()
            .mockResolvedValueOnce([[{ duplicate_group_count: '2' }], []])
            .mockResolvedValueOnce([[{ duplicate_group_count: 1 }], []])
            .mockResolvedValueOnce([[{ duplicate_group_count: BigInt(3) }], []]);

        const counts = await countDuplicateSecurityIndexGroups({ query });

        expect(counts).toEqual({
            paymentsStripePaymentId: 2,
            reviewsUserCourse: 1,
            certificatesUserCourse: 3,
            totalDuplicateGroups: 6,
        });

        expect(query).toHaveBeenNthCalledWith(1, PAYMENT_STRIPE_ID_DUPLICATE_GROUP_COUNT_SQL);
        expect(query).toHaveBeenNthCalledWith(2, REVIEW_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL);
        expect(query).toHaveBeenNthCalledWith(3, CERTIFICATE_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL);

        expect(PAYMENT_STRIPE_ID_DUPLICATE_GROUP_COUNT_SQL).toMatch(/SELECT COUNT\(\*\) AS duplicate_group_count/i);
        expect(PAYMENT_STRIPE_ID_DUPLICATE_GROUP_COUNT_SQL).toMatch(/WHERE stripe_payment_id IS NOT NULL/i);
        expect(PAYMENT_STRIPE_ID_DUPLICATE_GROUP_COUNT_SQL).toMatch(/GROUP BY stripe_payment_id/i);
        expect(PAYMENT_STRIPE_ID_DUPLICATE_GROUP_COUNT_SQL).toMatch(/HAVING COUNT\(\*\) > 1/i);
        expect(PAYMENT_STRIPE_ID_DUPLICATE_GROUP_COUNT_SQL).not.toMatch(/SELECT\s+(stripe_payment_id|\*)/i);

        expect(REVIEW_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL).toMatch(/SELECT COUNT\(\*\) AS duplicate_group_count/i);
        expect(REVIEW_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL).toMatch(/WHERE user_id IS NOT NULL AND course_id IS NOT NULL/i);
        expect(REVIEW_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL).toMatch(/GROUP BY user_id, course_id/i);
        expect(REVIEW_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL).toMatch(/HAVING COUNT\(\*\) > 1/i);
        expect(REVIEW_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL).not.toMatch(/SELECT\s+(user_id|course_id|\*)/i);

        expect(CERTIFICATE_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL).toMatch(/SELECT COUNT\(\*\) AS duplicate_group_count/i);
        expect(CERTIFICATE_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL).toMatch(/WHERE user_id IS NOT NULL AND course_id IS NOT NULL/i);
        expect(CERTIFICATE_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL).toMatch(/GROUP BY user_id, course_id/i);
        expect(CERTIFICATE_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL).toMatch(/HAVING COUNT\(\*\) > 1/i);
        expect(CERTIFICATE_USER_COURSE_DUPLICATE_GROUP_COUNT_SQL).not.toMatch(/SELECT\s+(user_id|course_id|\*)/i);
    });

    it('treats empty aggregate results as zero', async () => {
        const query = vi.fn().mockResolvedValue([[], []]);

        await expect(countDuplicateSecurityIndexGroups({ query })).resolves.toEqual({
            paymentsStripePaymentId: 0,
            reviewsUserCourse: 0,
            certificatesUserCourse: 0,
            totalDuplicateGroups: 0,
        });
    });

    it.each([
        ['non-numeric string', 'not-a-number'],
        ['empty string', ''],
        ['null', null],
        ['undefined', undefined],
        ['negative number', -1],
        ['float', 1.5],
        ['boolean', false],
    ])('rejects invalid aggregate count (%s) instead of returning a false pass', async (_label, invalidValue) => {
        const query = vi.fn().mockResolvedValueOnce([
            [{ duplicate_group_count: invalidValue }],
            [],
        ]);

        await expect(countDuplicateSecurityIndexGroups({ query })).rejects.toThrow(
            'Invalid duplicate group count for payments.stripe_payment_id',
        );
    });

    it('returns exit code 0 when no duplicates exist and exit code 2 when any table has duplicates', () => {
        expect(getSecurityIndexPreflightExitCode({
            paymentsStripePaymentId: 0,
            reviewsUserCourse: 0,
            certificatesUserCourse: 0,
            totalDuplicateGroups: 0,
        })).toBe(0);

        expect(getSecurityIndexPreflightExitCode({
            paymentsStripePaymentId: 1,
            reviewsUserCourse: 0,
            certificatesUserCourse: 0,
            totalDuplicateGroups: 1,
        })).toBe(2);

        expect(getSecurityIndexPreflightExitCode({
            paymentsStripePaymentId: 0,
            reviewsUserCourse: 2,
            certificatesUserCourse: 0,
            totalDuplicateGroups: 2,
        })).toBe(2);

        expect(getSecurityIndexPreflightExitCode({
            paymentsStripePaymentId: 0,
            reviewsUserCourse: 0,
            certificatesUserCourse: 1,
            totalDuplicateGroups: 1,
        })).toBe(2);
    });

    it('logs only aggregate counts and returns exit code 2 when duplicates are found', async () => {
        const query = vi.fn()
            .mockResolvedValueOnce([[{ duplicate_group_count: 0 }], []])
            .mockResolvedValueOnce([[{ duplicate_group_count: 2 }], []])
            .mockResolvedValueOnce([[{ duplicate_group_count: 0 }], []]);
        const lines: string[] = [];

        const result = await runSecurityIndexDuplicatePreflight({ query }, (line) => {
            lines.push(line);
        });

        expect(result.exitCode).toBe(2);
        expect(lines).toEqual(formatSecurityIndexPreflightReport(result.counts));
        expect(lines).toEqual([
            'Duplicate groups for uq_payments_stripe_payment_id: 0',
            'Duplicate groups for uq_reviews_user_course: 2',
            'Duplicate groups for uq_certificates_user_course: 0',
            'Total security index duplicate groups: 2',
        ]);
    });

    it('CLI runner returns exit code 0 on clean database and always closes connection', async () => {
        const query = vi.fn().mockResolvedValue([[{ duplicate_group_count: 0 }], []]);
        const end = vi.fn().mockResolvedValue(undefined);
        const createConnection = vi.fn().mockResolvedValue({ query, end });
        const log = vi.fn();

        const exitCode = await runSecurityIndexPreflightCli({
            databaseUrl: 'mysql://preflight:test@localhost:3306/milerdev_test',
            createConnection,
            log,
        });

        expect(exitCode).toBe(0);
        expect(createConnection).toHaveBeenCalledTimes(1);
        expect(end).toHaveBeenCalledTimes(1);
        expect(log).toHaveBeenCalledTimes(4);
    });

    it('CLI runner returns exit code 2 when duplicates exist and closes connection', async () => {
        const query = vi.fn()
            .mockResolvedValueOnce([[{ duplicate_group_count: 1 }], []])
            .mockResolvedValueOnce([[{ duplicate_group_count: 0 }], []])
            .mockResolvedValueOnce([[{ duplicate_group_count: 0 }], []]);
        const end = vi.fn().mockResolvedValue(undefined);
        const createConnection = vi.fn().mockResolvedValue({ query, end });
        const log = vi.fn();

        const exitCode = await runSecurityIndexPreflightCli({
            databaseUrl: 'mysql://preflight:test@localhost:3306/milerdev_test',
            createConnection,
            log,
        });

        expect(exitCode).toBe(2);
        expect(end).toHaveBeenCalledTimes(1);
    });

    it('CLI runner closes connection when query fails and throws if DATABASE_URL is missing', async () => {
        const previousDatabaseUrl = process.env.DATABASE_URL;
        delete process.env.DATABASE_URL;
        const createConnection = vi.fn();
        try {
            await expect(runSecurityIndexPreflightCli({ createConnection })).rejects.toThrow(
                'DATABASE_URL is not set',
            );
            expect(createConnection).not.toHaveBeenCalled();
        } finally {
            if (previousDatabaseUrl !== undefined) {
                process.env.DATABASE_URL = previousDatabaseUrl;
            }
        }

        const query = vi.fn().mockRejectedValue(new Error('query boom'));
        const end = vi.fn().mockResolvedValue(undefined);
        await expect(runSecurityIndexPreflightCli({
            databaseUrl: 'mysql://preflight:test@localhost:3306/milerdev_test',
            createConnection: vi.fn().mockResolvedValue({ query, end }),
            log: vi.fn(),
        })).rejects.toThrow('query boom');
        expect(end).toHaveBeenCalledTimes(1);
    });
});

describe('security hardening schema contract', () => {
    it('defines revoked_sessions with primary key and expiry/user indexes', () => {
        const config = getTableConfig(revokedSessions);
        expect(config.name).toBe('revoked_sessions');

        const sessionId = config.columns.find((col) => col.name === 'session_id');
        const userId = config.columns.find((col) => col.name === 'user_id');
        const expiresAt = config.columns.find((col) => col.name === 'expires_at');
        const revokedAt = config.columns.find((col) => col.name === 'revoked_at');

        expect(sessionId?.primary).toBe(true);
        expect(sessionId?.notNull).toBe(true);
        expect(userId?.notNull).toBe(true);
        expect(expiresAt?.notNull).toBe(true);
        expect(revokedAt?.notNull).toBe(true);

        const expiresIdx = config.indexes.find(
            (idx) => idx.config.name === 'idx_revoked_sessions_expires_at',
        );
        const userIdx = config.indexes.find(
            (idx) => idx.config.name === 'idx_revoked_sessions_user_id',
        );

        expect(expiresIdx?.config.unique).toBe(false);
        expect(expiresIdx?.config.columns.map((c) => ('name' in c ? c.name : null))).toEqual(['expires_at']);
        expect(userIdx?.config.unique).toBe(false);
        expect(userIdx?.config.columns.map((c) => ('name' in c ? c.name : null))).toEqual(['user_id']);
    });

    it('defines unique security indexes on payments, reviews, and certificates', () => {
        const paymentsIdx = getTableConfig(payments).indexes.find(
            (idx) => idx.config.name === 'uq_payments_stripe_payment_id',
        );
        expect(paymentsIdx?.config.unique).toBe(true);
        expect(paymentsIdx?.config.columns.map((c) => ('name' in c ? c.name : null))).toEqual([
            'stripe_payment_id',
        ]);

        const reviewsIdx = getTableConfig(reviews).indexes.find(
            (idx) => idx.config.name === 'uq_reviews_user_course',
        );
        expect(reviewsIdx?.config.unique).toBe(true);
        expect(reviewsIdx?.config.columns.map((c) => ('name' in c ? c.name : null))).toEqual([
            'user_id',
            'course_id',
        ]);

        const certificatesIdx = getTableConfig(certificates).indexes.find(
            (idx) => idx.config.name === 'uq_certificates_user_course',
        );
        expect(certificatesIdx?.config.unique).toBe(true);
        expect(certificatesIdx?.config.columns.map((c) => ('name' in c ? c.name : null))).toEqual([
            'user_id',
            'course_id',
        ]);
    });

    it('keeps migration 0031 strictly additive and zero-downtime compatible', () => {
        const migration = readFileSync(
            resolve(process.cwd(), 'drizzle/0031_daffy_ink.sql'),
            'utf8',
        );

        expect(migration).toMatch(/CREATE TABLE `revoked_sessions`/);
        expect(migration).toMatch(/PRIMARY KEY\(`session_id`\)/);
        expect(migration).toMatch(/CREATE INDEX `idx_revoked_sessions_expires_at` ON `revoked_sessions` \(`expires_at`\)/);
        expect(migration).toMatch(/CREATE INDEX `idx_revoked_sessions_user_id` ON `revoked_sessions` \(`user_id`\)/);
        expect(migration).toMatch(/ALTER TABLE `payments` ADD CONSTRAINT `uq_payments_stripe_payment_id` UNIQUE\(`stripe_payment_id`\)/);
        expect(migration).toMatch(/ALTER TABLE `reviews` ADD CONSTRAINT `uq_reviews_user_course` UNIQUE\(`user_id`,`course_id`\)/);
        expect(migration).toMatch(/ALTER TABLE `certificates` ADD CONSTRAINT `uq_certificates_user_course` UNIQUE\(`user_id`,`course_id`\)/);
        expect(migration).not.toMatch(/^\s*(DROP|DELETE|UPDATE|RENAME)\b/im);
    });
});
