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
  const localD1 = globalForDb.localD1 ?? createNodeSqliteD1(resolveLocalSqlitePath());

  if (process.env.NODE_ENV !== 'production') {
    globalForDb.localD1 = localD1;
  }

  return wrapD1Database(drizzle(localD1, { schema }));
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
  if (!isCloudflareWorkersRuntime()) {
    return createNodeDb();
  }

  // On Cloudflare Workers, resolve `env.DB` lazily inside request handling so
  // module evaluation never fails before bindings are attached.
  return new Proxy({} as AppDatabase, {
    get(_target, prop, receiver) {
      const client = createWorkersDb();
      const value = Reflect.get(client, prop, receiver);
      return typeof value === 'function' ? value.bind(client) : value;
    },
  });
}

export const db: AppDatabase = createDatabaseClient();
