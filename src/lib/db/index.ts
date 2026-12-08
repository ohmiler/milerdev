import { drizzle, type AnyD1Database, type DrizzleD1Database } from 'drizzle-orm/d1';
import { createNodeSqliteD1, type LocalD1Database } from './node-d1-adapter';
import * as schema from './schema';

export type AppDatabase = Omit<DrizzleD1Database<typeof schema>, 'transaction'> & {
  transaction<T>(work: (tx: AppDatabase) => Promise<T>): Promise<T>;
};

function wrapD1Database(client: DrizzleD1Database<typeof schema>): AppDatabase {
  const wrapped = client as unknown as AppDatabase;
  wrapped.transaction = async <T>(work: (tx: AppDatabase) => Promise<T>): Promise<T> => work(wrapped);
  return wrapped;
}

type DbGlobal = typeof globalThis & {
  localD1?: LocalD1Database;
  __cloudflareEnv?: { DB?: AnyD1Database };
};

function isCloudflareWorkersRuntime(): boolean {
  return typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
}

function resolveLocalSqlitePath(): string {
  const configured = process.env.SQLITE_DB_PATH?.trim();
  if (configured) return configured;
  return '.data/milerdev.sqlite';
}

function createNodeDb(): AppDatabase {
  const globalForDb = globalThis as DbGlobal;
  if (!globalForDb.localD1) {
    globalForDb.localD1 = createNodeSqliteD1(resolveLocalSqlitePath());
  }

  return wrapD1Database(drizzle(globalForDb.localD1, { schema }));
}

function resolveWorkersD1Binding(): AnyD1Database {
  const globalEnv = (globalThis as DbGlobal).__cloudflareEnv;
  if (globalEnv?.DB) {
    return globalEnv.DB;
  }

  const processEnv = process.env as unknown as { DB?: AnyD1Database };
  if (processEnv?.DB) {
    return processEnv.DB;
  }

  throw new Error('Cloudflare D1 binding `DB` is not attached to the Worker environment.');
}

function createWorkersDb(): AppDatabase {
  return wrapD1Database(drizzle(resolveWorkersD1Binding(), { schema }));
}

function createDatabaseClient(): AppDatabase {
  let cachedNodeDb: AppDatabase | undefined;

  // Resolve both Workers `env.DB` and local Node SQLite lazily on first use so
  // build-time page data collection never opens SQLite files during module evaluation.
  return new Proxy({} as AppDatabase, {
    get(_target, prop, receiver) {
      const client = isCloudflareWorkersRuntime()
        ? createWorkersDb()
        : (cachedNodeDb ??= createNodeDb());
      const value = Reflect.get(client, prop, receiver);
      return typeof value === 'function' ? value.bind(client) : value;
    },
  });
}

export const db: AppDatabase = createDatabaseClient();
