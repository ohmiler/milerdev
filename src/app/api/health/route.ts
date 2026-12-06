import { sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';

import { db } from '@/lib/db';
import { logError } from '@/lib/error-handler';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const HEALTH_TIMEOUT_MS = 3500;
const RESPONSE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
};

export async function GET() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      db.execute(sql`SELECT /*+ MAX_EXECUTION_TIME(3000) */ 1`),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(Object.assign(new Error('Health check timed out'), { code: 'HEALTH_CHECK_TIMEOUT' }));
        }, HEALTH_TIMEOUT_MS);
      }),
    ]);

    return NextResponse.json(
      { status: 'ok' },
      { headers: RESPONSE_HEADERS },
    );
  } catch (error) {
    logError(error, { action: 'health.db_check_failed' });
    return NextResponse.json(
      { status: 'unavailable' },
      { status: 503, headers: RESPONSE_HEADERS },
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}
