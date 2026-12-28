import type { LocalD1Database } from '@/lib/db/node-d1-adapter';

type Statement = {
  bind(...values: unknown[]): Statement;
  all(): Promise<unknown>;
  raw(): Promise<unknown>;
  first(column?: string): Promise<unknown>;
  run(): Promise<unknown>;
};

/**
 * Runs `work` and counts how many times it had to wait for the database. Statements sent together
 * are one wait; a statement sent after another one answered is a new one. From Bangkok each wait
 * costs a learner a noticeable part of a second (ADR 0026), so the pages keep this number low.
 */
export async function countDatabaseWaits<T>(work: () => Promise<T>): Promise<{ result: T; waits: number; statements: string[] }> {
  const client = (globalThis as { localD1?: LocalD1Database }).localD1;
  if (!client) throw new Error('Open the database before counting its waits');
  const target = client as unknown as { prepare(query: string): Statement };
  const original = target.prepare;
  const statements: string[] = [];
  let open = 0;
  let waits = 0;

  const send = async (query: string, run: () => Promise<unknown>) => {
    statements.push(query);
    if (open === 0) waits += 1;
    open += 1;
    try {
      // A real delay, so statements sent together overlap the way they do over a network.
      await new Promise((resolve) => setTimeout(resolve, 5));
      return await run();
    } finally {
      open -= 1;
    }
  };
  const watch = (query: string, statement: Statement): Statement => ({
    ...statement,
    bind: (...values) => watch(query, statement.bind(...values)),
    all: () => send(query, () => statement.all()),
    raw: () => send(query, () => statement.raw()),
    first: (column) => send(query, () => statement.first(column)),
    run: () => send(query, () => statement.run()),
  });

  target.prepare = (query) => watch(query, original.call(client, query));
  try {
    return { result: await work(), waits, statements };
  } finally {
    target.prepare = original;
  }
}
