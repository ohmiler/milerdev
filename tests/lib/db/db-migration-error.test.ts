import { describe, expect, it } from 'vitest';

import { getSafeMigrationFailureMessage } from '@/lib/db/migration-error';

describe('migration error logging', () => {
    it('keeps a safe database error code without exposing query data', () => {
        const error = {
            query: 'ALTER TABLE accounts ADD UNIQUE(provider, providerAccountId)',
            cause: {
                code: 'ER_DUP_ENTRY',
                sqlMessage: "Duplicate entry 'google-sensitive-provider-id'",
            },
        };

        const message = getSafeMigrationFailureMessage(error);

        expect(message).toBe('Migration failed (ER_DUP_ENTRY)');
        expect(message).not.toContain('google-sensitive-provider-id');
        expect(message).not.toContain('ALTER TABLE');
    });

    it('keeps safe SQLite and node:sqlite error codes without exposing query details', () => {
        const sqliteError = {
            cause: {
                code: 'SQLITE_CONSTRAINT_UNIQUE',
                message: 'UNIQUE constraint failed: users.email (secret@example.com)',
            },
        };
        const nodeSqliteError = {
            code: 'ERR_SQLITE_ERROR',
            message: 'no such table: secret_table',
        };

        const sqliteMsg = getSafeMigrationFailureMessage(sqliteError);
        expect(sqliteMsg).toBe('Migration failed (SQLITE_CONSTRAINT_UNIQUE)');
        expect(sqliteMsg).not.toContain('secret@example.com');

        const nodeMsg = getSafeMigrationFailureMessage(nodeSqliteError);
        expect(nodeMsg).toBe('Migration failed (ERR_SQLITE_ERROR)');
        expect(nodeMsg).not.toContain('secret_table');
    });

    it('falls back to a generic message for untrusted error codes', () => {
        const error = {
            code: 'bad code: secret-value',
            message: 'secret-value',
        };

        expect(getSafeMigrationFailureMessage(error)).toBe('Migration failed');
    });

    it('handles non-object failures without stringifying them', () => {
        expect(getSafeMigrationFailureMessage('secret-value')).toBe('Migration failed');
    });
});
