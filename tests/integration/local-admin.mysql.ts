import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import { hashPasswordDigest, verifyPassword } from '@/lib/auth/password-storage';
import { writeLocalAdmin } from '../../scripts/local-admin/write';
import { assertIsolatedIntegrationDb } from './db-guard';

let db: typeof import('@/lib/db').db;
const suffix = randomBytes(6).toString('hex');
const emails: string[] = [];
const email = (label: string) => {
    const value = `local-admin-${label}-${suffix}@example.test`;
    emails.push(value);
    return value;
};
const readUser = async (address: string) => (await db.select().from(schema.users).where(eq(schema.users.email, address)))[0];

beforeAll(async () => {
    assertIsolatedIntegrationDb();
    ({ db } = await import('@/lib/db'));
});

afterAll(async () => {
    if (!db) return;
    if (emails.length) await db.delete(schema.users).where(inArray(schema.users.email, emails));
});

describe('local admin tool on real SQLite/D1', () => {
    it('creates a verified admin that can sign in with the new password', async () => {
        const address = email('new');
        const password = `local admin ${suffix} passphrase`;

        const result = await writeLocalAdmin(db, { email: address, name: 'Owner' }, await hashPasswordDigest(password));

        expect(result.action).toBe('insert');
        const user = await readUser(address);
        expect(user).toMatchObject({ role: 'admin', name: 'Owner', deactivatedAt: null });
        expect(user.emailVerifiedAt).not.toBeNull();
        expect(await verifyPassword(password, user.passwordHash!)).toBe(true);
    });

    it('promotes an existing student, replaces the password and signs out old sessions', async () => {
        const address = email('existing');
        await db.insert(schema.users).values({ email: address, name: 'Student', role: 'student', sessionVersion: 2, passwordHash: await hashPasswordDigest('old password value long'), resetToken: 'pending-reset' });
        const password = `promoted ${suffix} passphrase`;

        const result = await writeLocalAdmin(db, { email: address, name: null }, await hashPasswordDigest(password));

        expect(result.action).toBe('update');
        const user = await readUser(address);
        expect(user).toMatchObject({ role: 'admin', name: 'Student', sessionVersion: 3, resetToken: null });
        expect(await verifyPassword(password, user.passwordHash!)).toBe(true);
        expect(await verifyPassword('old password value long', user.passwordHash!)).toBe(false);
    });
});
