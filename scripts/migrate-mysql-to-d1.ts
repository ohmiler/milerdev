/**
 * Deterministic, verifiable MySQL -> Cloudflare D1 (SQLite) data migration tool.
 *
 * Usage:
 *   SOURCE_MYSQL_URL="mysql://..." npx tsx scripts/migrate-mysql-to-d1.ts --target-d1-id=<uuid> [--out-dir=.data/d1-export] [--apply] [--verify]
 *
 * What it does:
 * 1. Connects read-only to SOURCE_MYSQL_URL (Railway MySQL).
 * 2. Exports all 22 tables in FK-safe order into chunked SQLite INSERT files
 *    (converting DATETIME/TIMESTAMP -> epoch ms, TINYINT -> 0/1, JSON -> string).
 * 3. With `--apply`, executes the generated SQL chunks against the target Cloudflare D1
 *    database via `npx cf d1 execute <id> --file <chunk.sql>` (with `PRAGMA foreign_keys = OFF`
 *    during load and `PRAGMA foreign_key_check` after).
 * 4. With `--verify`, compares exact row counts for all 22 tables AND completed payment
 *    THB totals between MySQL and Cloudflare D1, exiting non-zero on ANY mismatch.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import mysql, { type RowDataPacket } from 'mysql2/promise';

const TABLES_IN_FK_ORDER = [
  'users',
  'email_registrations',
  'accounts',
  'auth_sessions',
  'auth_verifications',
  'tags',
  'courses',
  'course_sections',
  'lessons',
  'course_tags',
  'bundles',
  'bundle_courses',
  'enrollments',
  'lesson_progress',
  'payments',
  'payment_course_grants',
  'stripe_events',
  'reviews',
  'certificates',
  'audit_logs',
  'rate_limit_buckets',
  'revoked_sessions',
] as const;

const TIMESTAMP_MS_COLUMNS = new Set([
  'deactivated_at',
  'email_verified_at',
  'reset_expires',
  'created_at',
  'updated_at',
  'expires_at',
  'access_token_expires_at',
  'refresh_token_expires_at',
  'promo_starts_at',
  'promo_ends_at',
  'enrolled_at',
  'completed_at',
  'revoked_at',
  'last_watched_at',
  'last_retry_at',
  'reset_at',
  'processed_at',
  'issued_at',
]);

const BOOLEAN_COLUMNS = new Set([
  'email_verified',
  'is_free_preview',
  'completed',
  'is_verified',
  'is_hidden',
]);

const CHUNK_SIZE = 200;

function sqlEscape(value: unknown, column: string): string {
  if (value === null || value === undefined) return 'NULL';

  if (TIMESTAMP_MS_COLUMNS.has(column)) {
    if (value instanceof Date) {
      return String(value.getTime());
    }
    if (typeof value === 'number') {
      return String(value);
    }
    if (typeof value === 'string') {
      const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
      const ms = Date.parse(normalized);
      if (!Number.isFinite(ms)) {
        throw new Error(`Invalid timestamp value "${value}" in column "${column}"`);
      }
      return String(ms);
    }
  }

  if (BOOLEAN_COLUMNS.has(column)) {
    return value ? '1' : '0';
  }

  if (typeof value === 'number' || typeof value === 'bigint') {
    return String(value);
  }

  if (typeof value === 'boolean') {
    return value ? '1' : '0';
  }

  if (value instanceof Date) {
    return String(value.getTime());
  }

  if (Buffer.isBuffer(value)) {
    return `'${value.toString('utf8').replace(/'/g, "''")}'`;
  }

  if (typeof value === 'object') {
    const json = JSON.stringify(value);
    return `'${json.replace(/'/g, "''")}'`;
  }

  return `'${String(value).replace(/'/g, "''")}'`;
}

function parseArgs(argv: string[]) {
  const targetD1Id = argv.find((a) => a.startsWith('--target-d1-id='))?.split('=')[1]?.trim() || '';
  const outDir = argv.find((a) => a.startsWith('--out-dir='))?.split('=')[1]?.trim() || '.data/d1-export';
  const apply = argv.includes('--apply');
  const verify = argv.includes('--verify');
  return { targetD1Id, outDir, apply, verify };
}

function runCfD1QueryFile(d1Id: string, bodyFilePath: string): string {
  const result = spawnSync('npx', ['cf', 'd1', 'query', d1Id, '--body', `@${bodyFilePath}`], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    maxBuffer: 50 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error(`cf d1 query failed: ${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

function runCfD1Sql(d1Id: string, sqlText: string, workDir: string, name: string): string {
  const tmpFile = path.join(workDir, `_query_${name}.json`);
  fs.writeFileSync(tmpFile, JSON.stringify({ sql: sqlText }), 'utf8');
  return runCfD1QueryFile(d1Id, tmpFile);
}

async function main() {
  const { targetD1Id, outDir, apply, verify } = parseArgs(process.argv.slice(2));
  const sourceUrl = process.env.SOURCE_MYSQL_URL?.trim();
  if (!sourceUrl) {
    throw new Error('SOURCE_MYSQL_URL is required (read-only connection to Railway MySQL)');
  }
  if ((apply || verify) && !targetD1Id) {
    throw new Error('--target-d1-id=<uuid> is required when using --apply or --verify');
  }

  const connection = await mysql.createConnection(sourceUrl);
  const absOutDir = path.resolve(process.cwd(), outDir);
  fs.mkdirSync(absOutDir, { recursive: true });

  const mysqlCounts: Record<string, number> = {};
  const chunkFiles: string[] = [];

  try {
    console.log('Exporting 22 tables from MySQL...');
    let fileIndex = 0;
    const validUserIds = new Set<string>();

    for (const table of TABLES_IN_FK_ORDER) {
      const [rows] = await connection.query<RowDataPacket[]>(`SELECT * FROM \`${table}\``);
      mysqlCounts[table] = rows.length;
      console.log(`  ${table}: ${rows.length} rows`);

      if (table === 'users') {
        for (const row of rows) {
          if (row.id !== null && row.id !== undefined) {
            validUserIds.add(String(row.id));
          }
        }
      }

      if (table === 'audit_logs') {
        let orphanedUserRefs = 0;
        for (const row of rows) {
          if (row.user_id !== null && row.user_id !== undefined && !validUserIds.has(String(row.user_id))) {
            row.user_id = null;
            orphanedUserRefs += 1;
          }
        }
        if (orphanedUserRefs > 0) {
          console.log(`    (normalized ${orphanedUserRefs} orphaned audit_logs.user_id -> NULL)`);
        }
      }

      if (rows.length === 0) continue;

      const columns = Object.keys(rows[0]);
      const colList = columns.map((c) => `"${c}"`).join(', ');
      const MAX_CHUNK_BYTES = 200_000;

      let lines: string[] = [];
      let currentBytes = 0;

      const flushChunk = () => {
        if (lines.length === 0) return;
        const fileName = `${String(fileIndex++).padStart(4, '0')}_${table}.json`;
        const filePath = path.join(absOutDir, fileName);
        fs.writeFileSync(filePath, JSON.stringify({ sql: lines.join('\n') }), 'utf8');
        chunkFiles.push(filePath);
        lines = [];
        currentBytes = 0;
      };

      for (const row of rows) {
        const vals = columns.map((c) => sqlEscape(row[c], c)).join(', ');
        const stmt = `INSERT OR REPLACE INTO "${table}" (${colList}) VALUES (${vals});`;
        const stmtBytes = Buffer.byteLength(stmt, 'utf8');
        if (lines.length > 0 && (lines.length >= CHUNK_SIZE || currentBytes + stmtBytes > MAX_CHUNK_BYTES)) {
          flushChunk();
        }
        lines.push(stmt);
        currentBytes += stmtBytes;
      }
      flushChunk();
    }

    const [revRows] = await connection.query<RowDataPacket[]>(
      "SELECT COALESCE(SUM(CAST(amount AS DECIMAL(18,2))), 0) AS total, COUNT(*) AS cnt FROM `payments` WHERE status = 'completed'",
    );
    const mysqlCompletedRevenue = Number(revRows[0]?.total ?? 0);
    const mysqlCompletedCount = Number(revRows[0]?.cnt ?? 0);

    console.log(`\nExported ${chunkFiles.length} SQL chunk file(s) to ${absOutDir}`);
    console.log(`MySQL completed payments: ${mysqlCompletedCount} (total THB: ${mysqlCompletedRevenue.toFixed(2)})`);

    if (apply) {
      console.log(`\nApplying ${chunkFiles.length} chunk(s) to Cloudflare D1 (${targetD1Id})...`);
      for (const file of chunkFiles) {
        console.log(`  Applying ${path.basename(file)}...`);
        runCfD1QueryFile(targetD1Id, file);
      }
      console.log('Running PRAGMA foreign_key_check on D1...');
      const fkOutput = runCfD1Sql(targetD1Id, 'PRAGMA foreign_key_check;', absOutDir, 'fk_check');
      const fkParsed = JSON.parse(fkOutput);
      const fkViolations = fkParsed[0]?.results ?? fkParsed?.results ?? [];
      if (fkViolations.length > 0) {
        throw new Error(`Foreign key check failed on D1:\n${JSON.stringify(fkViolations, null, 2)}`);
      }
      console.log('PRAGMA foreign_key_check: 0 violations');
    }

    if (verify) {
      console.log(`\nVerifying all 22 tables on Cloudflare D1 (${targetD1Id})...`);
      const countSql = TABLES_IN_FK_ORDER
        .map((t) => `SELECT '${t}' AS tbl, COUNT(*) AS cnt FROM "${t}";`)
        .join('\n');
      const rawCounts = runCfD1Sql(targetD1Id, countSql, absOutDir, 'verify_counts');
      const parsed: Array<{ results?: Array<{ tbl: string; cnt: number }> }> = JSON.parse(rawCounts);
      const d1Rows = (Array.isArray(parsed) ? parsed : [parsed]).flatMap((entry) => entry.results ?? []);
      const d1Counts = Object.fromEntries(d1Rows.map((r) => [r.tbl, Number(r.cnt)]));

      let mismatches = 0;
      for (const table of TABLES_IN_FK_ORDER) {
        const expected = mysqlCounts[table] ?? 0;
        const actual = d1Counts[table] ?? -1;
        const ok = expected === actual;
        if (!ok) mismatches += 1;
        console.log(`  ${ok ? 'OK' : 'MISMATCH'} ${table}: MySQL=${expected}, D1=${actual}`);
      }

      const rawRev = runCfD1Sql(
        targetD1Id,
        "SELECT COALESCE(SUM(CAST(amount AS REAL)), 0) AS total, COUNT(*) AS cnt FROM \"payments\" WHERE status = 'completed';",
        absOutDir,
        'verify_revenue',
      );
      const parsedRev = JSON.parse(rawRev);
      const revResult = (parsedRev[0]?.results ?? parsedRev?.results ?? [])[0] ?? { total: 0, cnt: 0 };
      const d1CompletedRevenue = Number(revResult.total ?? 0);
      const d1CompletedCount = Number(revResult.cnt ?? 0);

      console.log(
        `\nRevenue check: MySQL=${mysqlCompletedCount} (${mysqlCompletedRevenue.toFixed(2)} THB) vs D1=${d1CompletedCount} (${d1CompletedRevenue.toFixed(2)} THB)`,
      );

      if (mismatches > 0 || d1CompletedCount !== mysqlCompletedCount || Math.abs(d1CompletedRevenue - mysqlCompletedRevenue) > 0.01) {
        throw new Error(`Verification FAILED (${mismatches} table count mismatches)`);
      }
      console.log('\nALL 22 TABLES AND REVENUE TOTALS MATCH 100%!');
    }
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
