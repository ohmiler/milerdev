import { describe, expect, it } from 'vitest';

import {
    buildDbPoolConfig,
    DEFAULT_DB_CONNECT_TIMEOUT_MS,
    DEFAULT_DB_KEEP_ALIVE_INITIAL_DELAY_MS,
    DEFAULT_DB_POOL_LIMIT,
    DEFAULT_DB_POOL_QUEUE_LIMIT,
    MAX_DB_CONNECT_TIMEOUT_MS,
    MAX_DB_POOL_LIMIT,
    MAX_DB_POOL_QUEUE_LIMIT,
} from '@/lib/db/pool-config';

describe('buildDbPoolConfig', () => {
    it('returns hardened default pool settings when optional env vars are unset', () => {
        const config = buildDbPoolConfig({
            NODE_ENV: 'test',
            DATABASE_URL: 'mysql://user:pass@127.0.0.1:3306/milerdev',
        });

        expect(config).toEqual({
            uri: 'mysql://user:pass@127.0.0.1:3306/milerdev',
            connectionLimit: DEFAULT_DB_POOL_LIMIT,
            waitForConnections: true,
            queueLimit: DEFAULT_DB_POOL_QUEUE_LIMIT,
            connectTimeout: DEFAULT_DB_CONNECT_TIMEOUT_MS,
            enableKeepAlive: true,
            keepAliveInitialDelay: DEFAULT_DB_KEEP_ALIVE_INITIAL_DELAY_MS,
        });
        expect(config.queueLimit).toBeGreaterThan(0);
    });

    it('supports DB_POOL_LIMIT and falls back to legacy DB_CONNECTION_LIMIT', () => {
        expect(
            buildDbPoolConfig({
                NODE_ENV: 'test',
                DB_CONNECTION_LIMIT: '15',
            }).connectionLimit
        ).toBe(15);

        expect(
            buildDbPoolConfig({
                NODE_ENV: 'test',
                DB_POOL_LIMIT: '24',
                DB_CONNECTION_LIMIT: '15',
            }).connectionLimit
        ).toBe(24);
    });

    it('applies valid queueLimit and connectTimeout overrides', () => {
        const config = buildDbPoolConfig({
            NODE_ENV: 'test',
            DB_POOL_QUEUE_LIMIT: '120',
            DB_CONNECT_TIMEOUT_MS: '25000',
        });

        expect(config.queueLimit).toBe(120);
        expect(config.connectTimeout).toBe(25_000);
    });

    it('falls back to safe defaults for zero, negative, non-integer, or malformed values', () => {
        const invalidValues = ['', '   ', '0', '-5', '3.14', 'abc', '10px', 'Infinity', 'NaN'];

        for (const value of invalidValues) {
            const config = buildDbPoolConfig({
                NODE_ENV: 'test',
                DB_POOL_LIMIT: value,
                DB_POOL_QUEUE_LIMIT: value,
                DB_CONNECT_TIMEOUT_MS: value,
            });

            expect(config.connectionLimit).toBe(DEFAULT_DB_POOL_LIMIT);
            expect(config.queueLimit).toBe(DEFAULT_DB_POOL_QUEUE_LIMIT);
            expect(config.connectTimeout).toBe(DEFAULT_DB_CONNECT_TIMEOUT_MS);
        }
    });

    it('falls back from invalid DB_POOL_LIMIT to valid DB_CONNECTION_LIMIT', () => {
        const config = buildDbPoolConfig({
            NODE_ENV: 'test',
            DB_POOL_LIMIT: '0',
            DB_CONNECTION_LIMIT: '12',
        });

        expect(config.connectionLimit).toBe(12);
    });

    it('clamps excessively large overrides to safe upper bounds', () => {
        const config = buildDbPoolConfig({
            NODE_ENV: 'test',
            DB_POOL_LIMIT: '9999',
            DB_POOL_QUEUE_LIMIT: '999999',
            DB_CONNECT_TIMEOUT_MS: '9999999',
        });

        expect(config.connectionLimit).toBe(MAX_DB_POOL_LIMIT);
        expect(config.queueLimit).toBe(MAX_DB_POOL_QUEUE_LIMIT);
        expect(config.connectTimeout).toBe(MAX_DB_CONNECT_TIMEOUT_MS);
    });
});
