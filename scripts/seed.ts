import * as dotenv from 'dotenv';
import { createId } from '@paralleldrive/cuid2';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { hashNewPassword } from '../src/lib/auth/password-storage';
import { createNodeSqliteD1 } from '../src/lib/db/node-d1-adapter';
import * as schema from '../src/lib/db/schema';

// Load .env.local only in development
if (!process.env.SQLITE_DB_PATH) {
    dotenv.config({ path: '.env.local', quiet: true });
}

export function assertLocalSqliteSeedTarget(
    sqlitePath: string,
    nodeEnv: string | undefined,
): void {
    if (nodeEnv === 'production') {
        throw new Error('Database seed refuses to run when NODE_ENV=production');
    }
    const trimmed = sqlitePath.trim();
    if (!trimmed) {
        throw new Error('Database seed requires a local SQLITE_DB_PATH');
    }
}

async function main() {
    const sqlitePath = process.env.SQLITE_DB_PATH?.trim() || '.data/milerdev.sqlite';
    assertLocalSqliteSeedTarget(sqlitePath, process.env.NODE_ENV);

    // Screen all initial credentials before any database operation.
    const adminPassword = await hashNewPassword(process.env.INITIAL_ADMIN_PASSWORD ?? '');
    const instructorPassword = await hashNewPassword(process.env.INITIAL_INSTRUCTOR_PASSWORD ?? '');
    const studentPassword = await hashNewPassword(process.env.INITIAL_STUDENT_PASSWORD ?? '');

    const localD1 = createNodeSqliteD1(sqlitePath);
    const db = drizzle(localD1, { schema });
    const now = new Date();

    console.log(`Seeding local SQLite database (${sqlitePath})...\n`);

    try {
        // 1-3. USERS (idempotent by email)
        const seedUsers: Array<{
            email: string;
            passwordHash: string;
            name: string;
            role: 'admin' | 'instructor' | 'student';
        }> = [
            { email: 'admin@milerdev.com', passwordHash: adminPassword, name: 'Admin MilerDev', role: 'admin' },
            { email: 'instructor@milerdev.com', passwordHash: instructorPassword, name: 'Instructor Demo', role: 'instructor' },
            { email: 'student@milerdev.com', passwordHash: studentPassword, name: 'Student Demo', role: 'student' },
        ];

        const userIds: Record<string, string> = {};
        for (const entry of seedUsers) {
            await db.insert(schema.users).values({
                id: createId(),
                email: entry.email,
                passwordHash: entry.passwordHash,
                name: entry.name,
                role: entry.role,
                emailVerified: true,
                emailVerifiedAt: now,
                createdAt: now,
                updatedAt: now,
            }).onConflictDoNothing({ target: schema.users.email });

            const [row] = await db
                .select({ id: schema.users.id })
                .from(schema.users)
                .where(eq(schema.users.email, entry.email))
                .limit(1);
            if (!row) throw new Error(`Failed to resolve seeded user: ${entry.email}`);
            userIds[entry.role] = row.id;
        }

        // 4. COURSES (idempotent by slug)
        const seedCourses = [
            {
                key: 'course1',
                title: 'เริ่มต้น Web Development',
                slug: 'web-development-basics',
                description: 'เรียนรู้พื้นฐาน HTML, CSS, JavaScript สำหรับผู้เริ่มต้น',
                price: '0.00',
            },
            {
                key: 'course2',
                title: 'React & Next.js Masterclass',
                slug: 'react-nextjs-masterclass',
                description: 'คอร์สเรียน React และ Next.js แบบเจาะลึก ตั้งแต่พื้นฐานจนถึง Production',
                price: '1990.00',
            },
        ] as const;

        const courseIds: Record<string, string> = {};
        for (const entry of seedCourses) {
            await db.insert(schema.courses).values({
                id: createId(),
                title: entry.title,
                slug: entry.slug,
                description: entry.description,
                price: entry.price,
                status: 'published',
                instructorId: userIds.instructor,
                createdAt: now,
                updatedAt: now,
            }).onConflictDoNothing({ target: schema.courses.slug });

            const [row] = await db
                .select({ id: schema.courses.id })
                .from(schema.courses)
                .where(eq(schema.courses.slug, entry.slug))
                .limit(1);
            if (!row) throw new Error(`Failed to resolve seeded course: ${entry.slug}`);
            courseIds[entry.key] = row.id;
        }
        console.log('Seeded 2 courses (1 free, 1 paid)');

        // 5. LESSONS (insert only if course currently has no lessons)
        const lessonsData = [
            { courseId: courseIds.course1, title: 'Web ทำงานยังไง?', order: 0, free: true },
            { courseId: courseIds.course1, title: 'HTML พื้นฐาน', order: 1, free: true },
            { courseId: courseIds.course1, title: 'CSS Styling เบื้องต้น', order: 2, free: false },
            { courseId: courseIds.course1, title: 'JavaScript เบื้องต้น', order: 3, free: false },
            { courseId: courseIds.course2, title: 'ทำไมต้อง React?', order: 0, free: true },
            { courseId: courseIds.course2, title: 'Components & Props', order: 1, free: false },
            { courseId: courseIds.course2, title: 'State & Hooks', order: 2, free: false },
            { courseId: courseIds.course2, title: 'Next.js App Router', order: 3, free: false },
            { courseId: courseIds.course2, title: 'Server Components', order: 4, free: false },
            { courseId: courseIds.course2, title: 'Deploy to Production', order: 5, free: false },
        ];

        for (const lesson of lessonsData) {
            const [existing] = await db
                .select({ id: schema.lessons.id })
                .from(schema.lessons)
                .where(and(
                    eq(schema.lessons.courseId, lesson.courseId),
                    eq(schema.lessons.orderIndex, lesson.order),
                ))
                .limit(1);
            if (!existing) {
                await db.insert(schema.lessons).values({
                    id: createId(),
                    courseId: lesson.courseId,
                    title: lesson.title,
                    content: `<p>เนื้อหาบทเรียน: ${lesson.title}</p>`,
                    orderIndex: lesson.order,
                    isFreePreview: lesson.free,
                    createdAt: now,
                });
            }
        }
        console.log('Seeded 10 lessons');

        // 6. ENROLLMENT (student enrolled in free course)
        await db.insert(schema.enrollments).values({
            id: createId(),
            userId: userIds.student,
            courseId: courseIds.course1,
            enrolledAt: now,
            progressPercent: 25,
        }).onConflictDoNothing({
            target: [schema.enrollments.userId, schema.enrollments.courseId],
        });
        console.log('Seeded 1 enrollment (student -> free course)');

        // 7. TAGS (idempotent by slug)
        const tagIds: Record<string, string> = {};
        const tagsData = ['HTML', 'CSS', 'JavaScript', 'React', 'Next.js', 'TypeScript'];
        for (const tagName of tagsData) {
            const slug = tagName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/\./g, '');
            await db.insert(schema.tags).values({
                id: createId(),
                name: tagName,
                slug,
                createdAt: now,
            }).onConflictDoNothing({ target: schema.tags.slug });

            const [row] = await db
                .select({ id: schema.tags.id })
                .from(schema.tags)
                .where(eq(schema.tags.slug, slug))
                .limit(1);
            if (!row) throw new Error(`Failed to resolve seeded tag: ${tagName}`);
            tagIds[tagName] = row.id;
        }
        console.log('Seeded 6 tags');

        // 8. COURSE TAGS (idempotent by (courseId, tagId))
        const links: Array<[string, string]> = [
            [courseIds.course1, tagIds['HTML']],
            [courseIds.course1, tagIds['CSS']],
            [courseIds.course2, tagIds['React']],
            [courseIds.course2, tagIds['Next.js']],
        ];
        for (const [courseId, tagId] of links) {
            const [existing] = await db
                .select({ id: schema.courseTags.id })
                .from(schema.courseTags)
                .where(and(
                    eq(schema.courseTags.courseId, courseId),
                    eq(schema.courseTags.tagId, tagId),
                ))
                .limit(1);
            if (!existing) {
                await db.insert(schema.courseTags).values({
                    id: createId(),
                    courseId,
                    tagId,
                });
            }
        }
        console.log('Seeded course tags');
        console.log('\nSeed complete!');
    } finally {
        localD1.close();
    }
}

const isDirectExecution = process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/seed.ts');
if (isDirectExecution) {
    main().catch(() => {
        console.error('Seed failed');
        process.exit(1);
    });
}
