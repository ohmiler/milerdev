import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  activeCertificateColumns,
  activeCourseColumns,
  activePaymentColumns,
} from '@/lib/db/projections';

const SRC_ROOT = path.resolve(process.cwd(), 'src');

const DEPRECATED_COLUMNS = [
  'certificateColor',
  'certificateHeaderImage',
  'certificateBadge',
  'certificateTheme',
  'couponId',
  'attributedExposureId',
  'certificate_color',
  'certificate_header_image',
  'certificate_badge',
  'certificate_theme',
  'coupon_id',
  'attributed_exposure_id',
] as const;

const PROTECTED_TABLES = ['courses', 'payments', 'certificates', 'users'] as const;

/**
 * KNOWN INTERNAL AUTH CREDENTIAL READERS: these 4 files read auth-secret columns
 * (passwordHash/resetToken/sessionVersion) on `users` without serializing the row in responses.
 * Keep this list pinned so no other route or helper can introduce unqualified `SELECT *` on `users`,
 * and shrink this set as those auth modules move to explicit column projections.
 */
const USERS_UNQUALIFIED_READ_ALLOWLIST = new Set([
  'lib/auth/index.ts',
  'app/api/auth/change-password/route.ts',
  'app/api/auth/reset-password/route.ts',
  'app/api/auth/reset-password/confirm/route.ts',
]);

function walkTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkTsFiles(fullPath));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

function extractBalancedBlock(source: string, openBraceIdx: number): { full: string; topLevel: string } {
  let depth = 0;
  let endIdx = openBraceIdx;
  let topLevel = '';
  for (let i = openBraceIdx; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') {
      depth += 1;
      if (depth === 1) topLevel += ch;
    } else if (ch === '}') {
      if (depth === 1) topLevel += ch;
      depth -= 1;
      if (depth === 0) {
        endIdx = i;
        break;
      }
    } else if (depth === 1) {
      topLevel += ch;
    }
  }
  return { full: source.slice(openBraceIdx, endIdx + 1), topLevel };
}

function findUnqualifiedSelectViolations(source: string): string[] {
  const violations: string[] = [];

  const emptySelectPattern = new RegExp(
    `\\.select\\(\\s*\\)\\s*\\.from\\(\\s*(${PROTECTED_TABLES.join('|')})\\b`,
    'g',
  );
  for (const match of source.matchAll(emptySelectPattern)) {
    violations.push(`empty .select().from(${match[1]})`);
  }

  // Matches `.select({ course: courses })` or `.select({ payments })` where a whole table
  // schema object is embedded in the projection.
  const selectObjPattern = /\.select\(\s*\{/g;
  const tableValPattern = new RegExp(
    `(?::\\s*|[,{]\\s*)(${PROTECTED_TABLES.join('|')})\\s*(?=[,}])`,
  );
  for (const match of source.matchAll(selectObjPattern)) {
    const openBraceIdx = source.indexOf('{', match.index ?? 0);
    const { full } = extractBalancedBlock(source, openBraceIdx);
    const nested = tableValPattern.exec(full);
    if (nested) {
      violations.push(`table-object projection (${nested[1]})`);
    }
  }

  // Every relational query against a protected table must pass a top-level `columns:` map.
  const relationalPattern = new RegExp(
    `\\.query\\.(${PROTECTED_TABLES.join('|')})\\.(findFirst|findMany)\\(\\s*(\\{)?`,
    'g',
  );
  for (const match of source.matchAll(relationalPattern)) {
    if (!match[3]) {
      violations.push(`relational query.${match[1]}.${match[2]} missing options with explicit columns`);
      continue;
    }
    const openBraceIdx = source.indexOf('{', match.index ?? 0);
    const { topLevel } = extractBalancedBlock(source, openBraceIdx);
    if (!/\bcolumns\s*:/.test(topLevel)) {
      violations.push(`relational query.${match[1]}.${match[2]} missing explicit top-level columns`);
    }
  }

  return violations;
}

describe('Zero-downtime column-drop readiness', () => {
  it('excludes all deprecated columns from shared active projections', () => {
    for (const key of ['certificateColor', 'certificateHeaderImage', 'certificateBadge']) {
      expect(activeCourseColumns).not.toHaveProperty(key);
    }
    for (const key of ['certificateTheme', 'certificateHeaderImage']) {
      expect(activeCertificateColumns).not.toHaveProperty(key);
    }
    for (const key of ['couponId', 'attributedExposureId']) {
      expect(activePaymentColumns).not.toHaveProperty(key);
    }
  });

  it('has no remaining references to dropped columns anywhere in src', () => {
    const files = walkTsFiles(SRC_ROOT);
    const forbiddenPattern = new RegExp(`\\b(${DEPRECATED_COLUMNS.join('|')})\\b`);
    const offending: string[] = [];

    for (const file of files) {
      const rel = path.relative(SRC_ROOT, file).replace(/\\/g, '/');
      const content = fs.readFileSync(file, 'utf8');
      const match = forbiddenPattern.exec(content);
      if (match) offending.push(`${rel}: ${match[1]}`);
    }

    expect(offending).toEqual([]);
  });

  it('has no unqualified selects or relational queries on courses, payments, certificates, or users', () => {
    const files = walkTsFiles(SRC_ROOT);
    const offending: string[] = [];

    for (const file of files) {
      const rel = path.relative(SRC_ROOT, file).replace(/\\/g, '/');
      const content = fs.readFileSync(file, 'utf8');
      const violations = findUnqualifiedSelectViolations(content);
      for (const violation of violations) {
        const isAllowedAuthUsersRead =
          USERS_UNQUALIFIED_READ_ALLOWLIST.has(rel)
          && /\busers\b/.test(violation);
        if (!isAllowedAuthUsersRead) {
          offending.push(`${rel}: ${violation}`);
        }
      }
    }

    expect(offending).toEqual([]);
  });

  it('detects unqualified queries in violation snippets', () => {
    expect(findUnqualifiedSelectViolations('db.select().from(courses)')).toHaveLength(1);
    expect(findUnqualifiedSelectViolations('db.select().from(users)')).toHaveLength(1);
    expect(findUnqualifiedSelectViolations('db.select({ course: courses }).from(enrollments)')).toHaveLength(1);
    expect(findUnqualifiedSelectViolations('db.select({ user: users }).from(enrollments)')).toHaveLength(1);
    expect(findUnqualifiedSelectViolations('db.select({ enrollment: enrollments, course: courses }).from(enrollments)')).toHaveLength(1);
    expect(findUnqualifiedSelectViolations('db.select({ courses }).from(courses)')).toHaveLength(1);
    expect(findUnqualifiedSelectViolations('db.select({ users }).from(users)')).toHaveLength(1);
    expect(findUnqualifiedSelectViolations('db.select({ course: { id: courses.id }, orderIndex: bundleCourses.orderIndex }).from(bundleCourses)')).toEqual([]);
    expect(findUnqualifiedSelectViolations('db.select({ id: users.id, name: users.name }).from(users)')).toEqual([]);
    expect(findUnqualifiedSelectViolations('db.query.payments.findFirst()')).toHaveLength(1);
    expect(findUnqualifiedSelectViolations('db.query.payments.findFirst({ where: eq(payments.id, id) })')).toHaveLength(1);
    expect(findUnqualifiedSelectViolations('db.query.users.findFirst({ where: eq(users.id, id) })')).toHaveLength(1);
    expect(
      findUnqualifiedSelectViolations(
        'db.query.courses.findFirst({ where: eq(courses.id, id), with: { lessons: { columns: { id: true } } } })',
      ),
    ).toHaveLength(1);
    expect(findUnqualifiedSelectViolations('db.query.payments.findFirst({ where: eq(payments.id, id), columns: { id: true } })')).toEqual([]);
    expect(findUnqualifiedSelectViolations('db.query.users.findFirst({ where: eq(users.id, id), columns: { id: true } })')).toEqual([]);
  });
});
