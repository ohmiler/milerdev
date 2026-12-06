import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import { buildDbPoolConfig } from './pool-config';
import * as schema from './schema';

const globalForDb = globalThis as unknown as {
    mysqlPool: mysql.Pool | undefined;
    mysqlPoolClosing: Promise<void> | undefined;
};

const connection = globalForDb.mysqlPool ?? mysql.createPool(buildDbPoolConfig(process.env));

if (process.env.NODE_ENV !== 'production') {
    globalForDb.mysqlPool = connection;
}

export const db = drizzle(connection, { schema, mode: 'default' });

export function closeDbPool(): Promise<void> {
    if (!globalForDb.mysqlPoolClosing) {
        globalForDb.mysqlPoolClosing = connection.end().catch(() => undefined);
    }
    return globalForDb.mysqlPoolClosing;
}
