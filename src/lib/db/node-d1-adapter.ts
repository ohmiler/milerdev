/**
 * Node.js local D1-compatible adapter backed by Node's built-in `node:sqlite`
 * (`DatabaseSync`). Loaded lazily via `process.getBuiltinModule('node:sqlite')`
 * so Cloudflare Workers bundlers never attempt to resolve Node-only modules.
 */

import type { AnyD1Database } from 'drizzle-orm/d1';

type NodeSqliteStatement = {
  all(...params: unknown[]): unknown[];
  get(...params: unknown[]): Record<string, unknown> | undefined;
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  setReturnArrays?: (enabled: boolean) => void;
};

type NodeSqliteDatabase = {
  exec(sql: string): void;
  prepare(sql: string): NodeSqliteStatement;
  close(): void;
};

type NodeSqliteModule = {
  DatabaseSync: new (location: string) => NodeSqliteDatabase;
};

type NodeFsModule = {
  mkdirSync(path: string, options?: { recursive?: boolean }): void;
};

type NodePathModule = {
  dirname(path: string): string;
};

type BoundStatement = {
  readonly query: string;
  readonly params: unknown[];
  bind(...values: unknown[]): BoundStatement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: true; meta: { changes: number; last_row_id: number } }>;
  raw<T = unknown[]>(): Promise<T[]>;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run(): Promise<{ results: unknown[]; success: true; meta: { changes: number; last_row_id: number } }>;
};

function normalizeParams(values: unknown[]): unknown[] {
  return values.map((v) => {
    if (v === undefined) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (v instanceof Date) return v.getTime();
    return v;
  });
}

function toPlainRow<T>(row: Record<string, unknown>): T {
  return Object.assign({}, row) as T;
}

export type LocalD1Database = AnyD1Database & {
  close(): void;
  $sqlite: NodeSqliteDatabase;
};

export function createNodeSqliteD1(dbPath: string): LocalD1Database {
  const getBuiltin = (process as unknown as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
  if (typeof getBuiltin !== 'function') {
    throw new Error('process.getBuiltinModule is required for local node:sqlite D1 adapter (Node 22.3+)');
  }

  const sqliteMod = getBuiltin('node:sqlite') as NodeSqliteModule | undefined;
  if (!sqliteMod?.DatabaseSync) {
    throw new Error('Built-in node:sqlite module is unavailable in this Node.js runtime');
  }

  if (dbPath !== ':memory:') {
    const fsMod = getBuiltin('node:fs') as NodeFsModule | undefined;
    const pathMod = getBuiltin('node:path') as NodePathModule | undefined;
    if (fsMod && pathMod) {
      fsMod.mkdirSync(pathMod.dirname(dbPath), { recursive: true });
    }
  }

  const sqlite = new sqliteMod.DatabaseSync(dbPath);
  sqlite.exec('PRAGMA busy_timeout = 5000;');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec('PRAGMA journal_mode = WAL;');

  const createStatement = (query: string, params: unknown[] = []): BoundStatement => {
    const stmtObj: BoundStatement = {
      query,
      params,
      bind(...values: unknown[]) {
        return createStatement(query, normalizeParams(values));
      },
      async all<T = Record<string, unknown>>() {
        const prepared = sqlite.prepare(query);
        const rows = (prepared.all(...params) as Record<string, unknown>[]).map((row) => toPlainRow<T>(row));
        return {
          results: rows,
          success: true,
          meta: { changes: 0, last_row_id: 0 },
        };
      },
      async raw<T = unknown[]>() {
        const prepared = sqlite.prepare(query);
        if (typeof prepared.setReturnArrays === 'function') {
          prepared.setReturnArrays(true);
          return prepared.all(...params) as T[];
        }
        const rows = prepared.all(...params) as Record<string, unknown>[];
        return rows.map((row) => Object.values(row)) as T[];
      },
      async first<T = Record<string, unknown>>(colName?: string) {
        const prepared = sqlite.prepare(query);
        const row = prepared.get(...params);
        if (!row) return null;
        const plain = toPlainRow<Record<string, unknown>>(row);
        if (colName !== undefined) {
          return (plain[colName] ?? null) as T | null;
        }
        return plain as T;
      },
      async run() {
        const prepared = sqlite.prepare(query);
        const info = prepared.run(...params);
        return {
          results: [],
          success: true,
          meta: {
            changes: Number(info.changes ?? 0),
            last_row_id: Number(info.lastInsertRowid ?? 0),
          },
        };
      },
    };
    return stmtObj;
  };

  const d1 = {
    $sqlite: sqlite,
    prepare(query: string) {
      return createStatement(query);
    },
    async batch(statements: BoundStatement[]) {
      const results: Array<{ results: unknown[]; success: true; meta: { changes: number; last_row_id: number } }> = [];
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        for (const stmt of statements) {
          const trimmed = stmt.query.trimStart().toUpperCase();
          const returnsRows =
            trimmed.startsWith('SELECT') ||
            trimmed.startsWith('WITH') ||
            trimmed.startsWith('PRAGMA') ||
            trimmed.includes(' RETURNING ');
          const prepared = sqlite.prepare(stmt.query);
          if (returnsRows) {
            const rows = (prepared.all(...stmt.params) as Record<string, unknown>[]).map((row) => toPlainRow(row));
            results.push({
              results: rows,
              success: true,
              meta: { changes: rows.length, last_row_id: 0 },
            });
          } else {
            const info = prepared.run(...stmt.params);
            results.push({
              results: [],
              success: true,
              meta: {
                changes: Number(info.changes ?? 0),
                last_row_id: Number(info.lastInsertRowid ?? 0),
              },
            });
          }
        }
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
    async exec(query: string) {
      const start = Date.now();
      sqlite.exec(query);
      return { count: 1, duration: Date.now() - start };
    },
    close() {
      sqlite.close();
    },
  };

  return d1 as unknown as LocalD1Database;
}
