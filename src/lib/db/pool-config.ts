import type mysql from 'mysql2/promise';

export const DEFAULT_DB_POOL_LIMIT = 10;
export const MAX_DB_POOL_LIMIT = 100;
export const DEFAULT_DB_POOL_QUEUE_LIMIT = 50;
export const MAX_DB_POOL_QUEUE_LIMIT = 1_000;
export const DEFAULT_DB_CONNECT_TIMEOUT_MS = 10_000;
export const MAX_DB_CONNECT_TIMEOUT_MS = 120_000;
export const DEFAULT_DB_KEEP_ALIVE_INITIAL_DELAY_MS = 10_000;

function parseOptionalPositiveInt(raw: string | undefined, max: number): number | undefined {
    if (raw === undefined) return undefined;
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return undefined;

    const parsed = Number.parseInt(trimmed, 10);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
        return undefined;
    }

    return Math.min(parsed, max);
}

export function buildDbSslConfig(
    env: NodeJS.ProcessEnv = process.env
): mysql.SslOptions | undefined {
    if (env.DB_SSL?.trim().toLowerCase() !== 'require') {
        return undefined;
    }

    return {
        rejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED?.trim().toLowerCase() !== 'false',
    };
}

export function buildDbPoolConfig(
    env: NodeJS.ProcessEnv = process.env
): mysql.PoolOptions {
    const connectionLimit =
        parseOptionalPositiveInt(env.DB_POOL_LIMIT, MAX_DB_POOL_LIMIT)
        ?? parseOptionalPositiveInt(env.DB_CONNECTION_LIMIT, MAX_DB_POOL_LIMIT)
        ?? DEFAULT_DB_POOL_LIMIT;

    const queueLimit =
        parseOptionalPositiveInt(env.DB_POOL_QUEUE_LIMIT, MAX_DB_POOL_QUEUE_LIMIT)
        ?? DEFAULT_DB_POOL_QUEUE_LIMIT;

    const connectTimeout =
        parseOptionalPositiveInt(env.DB_CONNECT_TIMEOUT_MS, MAX_DB_CONNECT_TIMEOUT_MS)
        ?? DEFAULT_DB_CONNECT_TIMEOUT_MS;

    const ssl = buildDbSslConfig(env);

    return {
        uri: env.DATABASE_URL,
        connectionLimit,
        waitForConnections: true,
        queueLimit,
        connectTimeout,
        enableKeepAlive: true,
        keepAliveInitialDelay: DEFAULT_DB_KEEP_ALIVE_INITIAL_DELAY_MS,
        ...(ssl ? { ssl } : {}),
    };
}
