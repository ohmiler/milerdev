import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import {
    buildDbPoolConfig,
    buildHyperdrivePoolConfig,
    type HyperdriveBinding,
} from './pool-config';
import * as schema from './schema';

type AppDatabase = MySql2Database<typeof schema> & { $client: mysql.Pool };

type DbGlobal = typeof globalThis & {
    mysqlPool?: mysql.Pool;
    __cloudflareEnv?: { HYPERDRIVE?: HyperdriveBinding };
};

function isCloudflareWorkersRuntime(): boolean {
    return typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
}

function createNodeDb(): AppDatabase {
    const globalForDb = globalThis as DbGlobal;
    const connection = globalForDb.mysqlPool ?? mysql.createPool(buildDbPoolConfig(process.env));

    if (process.env.NODE_ENV !== 'production') {
        globalForDb.mysqlPool = connection;
    }

    return drizzle(connection, { schema, mode: 'default' });
}

function resolveHyperdriveBinding(): HyperdriveBinding | null {
    const globalEnv = (globalThis as DbGlobal).__cloudflareEnv;
    if (globalEnv?.HYPERDRIVE?.host) {
        return globalEnv.HYPERDRIVE;
    }

    const processEnv = process.env as unknown as { HYPERDRIVE?: HyperdriveBinding };
    if (processEnv?.HYPERDRIVE?.host) {
        return processEnv.HYPERDRIVE;
    }

    return null;
}

function createWorkersDb(): AppDatabase {
    const hyperdrive = resolveHyperdriveBinding();
    const poolOptions: mysql.PoolOptions = hyperdrive
        ? buildHyperdrivePoolConfig(hyperdrive, process.env)
        : {
            ...buildDbPoolConfig(process.env),
            disableEval: true,
            maxIdle: 0,
            idleTimeout: 1,
            enableKeepAlive: false,
        };

    return drizzle(mysql.createPool(poolOptions), { schema, mode: 'default' });
}

function createDatabaseClient(): AppDatabase {
    if (!isCloudflareWorkersRuntime()) {
        return createNodeDb();
    }

    // On Cloudflare Workers, resolve Hyperdrive lazily inside request handling so
    // module evaluation never opens sockets or fails before bindings are attached.
    return new Proxy({} as AppDatabase, {
        get(_target, prop, receiver) {
            const client = createWorkersDb();
            const value = Reflect.get(client, prop, receiver);
            return typeof value === 'function' ? value.bind(client) : value;
        },
    });
}

export const db: AppDatabase = createDatabaseClient();
