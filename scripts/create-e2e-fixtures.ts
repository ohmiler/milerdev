import { drizzle } from 'drizzle-orm/d1';

import { E2E_FIXTURES } from '../e2e/fixtures';
import { createNodeSqliteD1, type LocalD1Database } from '../src/lib/db/node-d1-adapter';
import * as schema from '../src/lib/db/schema';
import { REQUIRED_E2E_TABLES } from './e2e-fixture-database';

class E2EFixtureError extends Error {}

const FIXED_TIME = new Date('2026-01-15T02:00:00.000Z');

function assertE2ESqlitePath(rawPath: string | undefined): string {
  const trimmed = rawPath?.trim() ?? '';
  if (!trimmed || !trimmed.toLowerCase().includes('milerdev_e2e')) {
    throw new E2EFixtureError(
      'Refusing to seed fixtures: E2E_SQLITE_DB_PATH (or SQLITE_DB_PATH) must point to a dedicated milerdev_e2e SQLite file',
    );
  }
  return trimmed;
}

function inspectDatabase(localD1: LocalD1Database) {
  const tableRows = localD1.$sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all() as Array<{ name: string }>;
  const tableNames = new Set(tableRows.map((row) => row.name));
  const missingTables = REQUIRED_E2E_TABLES.filter((table) => !tableNames.has(table));
  if (missingTables.length > 0) {
    throw new E2EFixtureError(`Missing required E2E tables: ${missingTables.join(', ')}`);
  }

  const migrationCount = tableNames.has('__drizzle_migrations')
    ? Number((localD1.$sqlite.prepare('SELECT COUNT(*) AS count FROM "__drizzle_migrations"').get() as { count: number } | undefined)?.count ?? 0)
    : 0;
  if (migrationCount < 1) {
    throw new E2EFixtureError('Refusing to seed fixtures: database has no applied Drizzle migrations');
  }

  const domainTables = [...tableNames].filter((table) => table !== '__drizzle_migrations');
  let existingDomainRows = 0;
  for (const table of domainTables) {
    const escaped = table.replace(/"/g, '""');
    const row = localD1.$sqlite.prepare(`SELECT COUNT(*) AS count FROM "${escaped}"`).get() as { count: number } | undefined;
    existingDomainRows += Number(row?.count ?? 0);
  }
  if (existingDomainRows > 0) {
    throw new E2EFixtureError(`Refusing to seed fixtures: target database already contains ${existingDomainRows} rows`);
  }
}

function assertExactIds(label: string, actual: string[], expected: string[]): void {
  const normalizedActual = [...actual].sort();
  const normalizedExpected = [...expected].sort();
  if (JSON.stringify(normalizedActual) !== JSON.stringify(normalizedExpected)) {
    throw new E2EFixtureError(`${label} fixture readback did not match the manifest`);
  }
}

async function assertFixtureReadback(fixtureDb: ReturnType<typeof drizzle<typeof schema>>): Promise<void> {
  const [
    seededUsers,
    seededCourses,
    seededBundles,
    seededBundleCourses,
    seededEnrollments,
    seededPayments,
    seededCertificates,
  ] = await Promise.all([
    fixtureDb.select().from(schema.users),
    fixtureDb.select().from(schema.courses),
    fixtureDb.select().from(schema.bundles),
    fixtureDb.select().from(schema.bundleCourses),
    fixtureDb.select().from(schema.enrollments),
    fixtureDb.select().from(schema.payments),
    fixtureDb.select().from(schema.certificates),
  ]);

  const expectedUsers = [
    ...Object.values(E2E_FIXTURES.users),
    ...Object.values(E2E_FIXTURES.buyers),
  ];
  assertExactIds('user', seededUsers.map(({ id }) => id), expectedUsers.map(({ id }) => id));
  assertExactIds('course', seededCourses.map(({ id }) => id), Object.values(E2E_FIXTURES.courses).map(({ id }) => id));
  assertExactIds('enrollment', seededEnrollments.map(({ id }) => id), Object.values(E2E_FIXTURES.enrollments).map(({ id }) => id));
  assertExactIds('payment', seededPayments.map(({ id }) => id), Object.values(E2E_FIXTURES.payments).map(({ id }) => id));
  assertExactIds('certificate', seededCertificates.map(({ id }) => id), Object.values(E2E_FIXTURES.certificates).map(({ id }) => id));

  if (
    seededCourses.some(({ status }) => status !== 'published')
    || seededCourses.find(({ id }) => id === E2E_FIXTURES.courses.longThai.id)?.title
      !== E2E_FIXTURES.courses.longThai.title
  ) {
    throw new E2EFixtureError('Course fixture readback violated published or long-Thai state');
  }

  const bundle = seededBundles.find(({ id }) => id === E2E_FIXTURES.bundle.id);
  if (seededBundles.length !== 1 || bundle?.status !== 'published' || seededBundleCourses.length !== 2) {
    throw new E2EFixtureError('Published Bundle fixture readback did not match the manifest');
  }

  for (const payment of Object.values(E2E_FIXTURES.payments)) {
    const actual = seededPayments.find(({ id }) => id === payment.id);
    if (actual?.status !== payment.status || actual.userId !== payment.userId) {
      throw new E2EFixtureError(`Payment ${payment.status} fixture readback did not match the manifest`);
    }
  }

  const completedAccess = seededEnrollments.find(({ id }) => id === E2E_FIXTURES.enrollments.paymentCompleted.id);
  if (
    completedAccess?.userId !== E2E_FIXTURES.payments.completed.userId
    || Object.values(E2E_FIXTURES.payments)
      .filter(({ status }) => status !== 'completed')
      .some(({ userId }) => seededEnrollments.some((enrollment) => enrollment.userId === userId))
  ) {
    throw new E2EFixtureError('Payment access fixtures are not isolated by authoritative state');
  }

  const activeCertificate = seededCertificates.find(({ id }) => id === E2E_FIXTURES.certificates.active.id);
  const revokedCertificate = seededCertificates.find(({ id }) => id === E2E_FIXTURES.certificates.revoked.id);
  if (
    activeCertificate?.revokedAt
    || !revokedCertificate?.revokedAt
    || seededCertificates.some(({ courseId }) => courseId === E2E_FIXTURES.courses.certificateMissing.id)
  ) {
    throw new E2EFixtureError('Certificate state fixtures did not match active/revoked/missing');
  }

  const emptyMemberId = E2E_FIXTURES.users.emptyMember.id;
  if (
    seededEnrollments.some(({ userId }) => userId === emptyMemberId)
    || seededPayments.some(({ userId }) => userId === emptyMemberId)
    || seededCertificates.some(({ userId }) => userId === emptyMemberId)
  ) {
    throw new E2EFixtureError('Empty-data member fixture unexpectedly owns domain records');
  }
}

async function seedFixtures(localD1: LocalD1Database): Promise<void> {
  const fixtureDb = drizzle(localD1, { schema });
  const {
    users,
    buyers,
    courses,
    lessons,
    bundle,
    enrollments,
    payments,
    certificates,
  } = E2E_FIXTURES;

  await fixtureDb.batch([
    fixtureDb.insert(schema.users).values(
      [...Object.values(users), ...Object.values(buyers)].map((user) => ({
        ...user,
        emailVerifiedAt: FIXED_TIME,
        createdAt: FIXED_TIME,
        updatedAt: FIXED_TIME,
      })),
    ),
    fixtureDb.insert(schema.courses).values(
      Object.values(courses).map((course) => ({
        ...course,
        status: 'published' as const,
        instructorId: users.instructor.id,
        createdAt: FIXED_TIME,
        updatedAt: FIXED_TIME,
      })),
    ),
    fixtureDb.insert(schema.lessons).values([
      { ...lessons.paid, title: 'บทเรียนคอร์สชำระเงิน E2E', content: '<p>เนื้อหาทดสอบ</p>', videoDuration: 600, orderIndex: 1, isFreePreview: false, createdAt: FIXED_TIME },
      { ...lessons.freePreview, title: 'บทเรียนทดลองฟรี E2E', content: '<p>เนื้อหาทดลองฟรี</p>', videoDuration: 300, orderIndex: 1, isFreePreview: true, createdAt: FIXED_TIME },
      { ...lessons.certificateMissing, title: 'บทเรียนใบรับรองค้าง E2E', content: '<p>เนื้อหาทดสอบ</p>', videoDuration: 480, orderIndex: 1, isFreePreview: false, createdAt: FIXED_TIME },
      { ...lessons.longThai, title: 'บทเรียนชื่อยาวภาษาไทย E2E', content: '<p>เนื้อหาทดสอบ responsive</p>', videoDuration: 420, orderIndex: 1, isFreePreview: true, createdAt: FIXED_TIME },
    ]),
    fixtureDb.insert(schema.enrollments).values([
      { ...enrollments.active, enrolledAt: FIXED_TIME, progressPercent: 50 },
      { ...enrollments.certificateActive, enrolledAt: FIXED_TIME, progressPercent: 100, completedAt: FIXED_TIME },
      { ...enrollments.certificateRevoked, enrolledAt: FIXED_TIME, progressPercent: 100, completedAt: FIXED_TIME },
      { ...enrollments.certificateMissing, enrolledAt: FIXED_TIME, progressPercent: 100, completedAt: FIXED_TIME },
      { ...enrollments.paymentCompleted, enrolledAt: FIXED_TIME, progressPercent: 0 },
    ]),
    fixtureDb.insert(schema.lessonProgress).values({
      id: 'e2e-progress-active',
      userId: users.learner.id,
      lessonId: lessons.paid.id,
      completed: false,
      watchTimeSeconds: 180,
      lastWatchedAt: FIXED_TIME,
    }),
    fixtureDb.insert(schema.bundles).values({
      ...bundle,
      description: 'Bundle deterministic สำหรับ required E2E',
      status: 'published',
      createdAt: FIXED_TIME,
      updatedAt: FIXED_TIME,
    }),
    fixtureDb.insert(schema.bundleCourses).values([
      { id: 'e2e-bundle-course-paid', bundleId: bundle.id, courseId: courses.paid.id, orderIndex: 0 },
      { id: 'e2e-bundle-course-free', bundleId: bundle.id, courseId: courses.free.id, orderIndex: 1 },
    ]),
    fixtureDb.insert(schema.payments).values(
      Object.values(payments).map((payment) => ({
        ...payment,
        courseId: courses.paid.id,
        currency: 'THB',
        method: 'stripe' as const,
        stripePaymentId: `e2e-stripe-${payment.status}`,
        itemTitle: courses.paid.title,
        createdAt: FIXED_TIME,
      })),
    ),
    fixtureDb.insert(schema.certificates).values([
      {
        ...certificates.active,
        userId: users.learner.id,
        certificateCode: certificates.active.code,
        recipientName: users.learner.name,
        courseTitle: courses.longThai.title,
        completedAt: FIXED_TIME,
        issuedAt: FIXED_TIME,
      },
      {
        ...certificates.revoked,
        userId: users.learner.id,
        certificateCode: certificates.revoked.code,
        recipientName: users.learner.name,
        courseTitle: courses.free.title,
        completedAt: FIXED_TIME,
        issuedAt: FIXED_TIME,
        revokedAt: FIXED_TIME,
        revokedReason: 'เพิกถอนสำหรับสถานะทดสอบ E2E',
      },
    ]),
  ]);

  await assertFixtureReadback(fixtureDb);
}

async function main(): Promise<void> {
  const dbPath = assertE2ESqlitePath(process.env.E2E_SQLITE_DB_PATH || process.env.SQLITE_DB_PATH);
  const localD1 = createNodeSqliteD1(dbPath);
  try {
    inspectDatabase(localD1);
    await seedFixtures(localD1);

    console.log(JSON.stringify({
      status: 'created-and-verified',
      database: dbPath,
      scenarioCounts: {
        users: Object.keys(E2E_FIXTURES.users).length,
        buyers: Object.keys(E2E_FIXTURES.buyers).length,
        courses: Object.keys(E2E_FIXTURES.courses).length,
        payments: Object.keys(E2E_FIXTURES.payments).length,
        certificates: Object.keys(E2E_FIXTURES.certificates).length,
      },
      canonicalCourseSlug: E2E_FIXTURES.courses.paid.slug,
    }));
  } finally {
    localD1.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'E2E fixture creation failed');
  process.exit(1);
});
