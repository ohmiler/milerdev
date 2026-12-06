import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { bundles, bundleCourses, courses, auditLogs } from '@/lib/db/schema';
import { eq, asc } from 'drizzle-orm';
import { createAuditLogValues, getAuditContext } from '@/lib/auditLog';
import { revalidateBundleCatalog } from '@/lib/content/revalidate';
import { BundleMutationError, updateBundleWithIntegrity } from '@/lib/commerce/bundle-mutation';
import { adminBundleMutationSchema, sanitizeBundleSlug } from '@/lib/validations/bundle';
import { logError } from '@/lib/error-handler';

interface Props {
    params: Promise<{ id: string }>;
}

// GET /api/admin/bundles/[id] - Get single bundle
export async function GET(_request: Request, { params }: Props) {
    try {
        const authResult = await requireAdmin();
        if (authResult instanceof NextResponse) return authResult;

        const { id } = await params;
        const [bundle] = await db.select().from(bundles).where(eq(bundles.id, id)).limit(1);

        if (!bundle) {
            return NextResponse.json({ error: 'ไม่พบ Bundle' }, { status: 404 });
        }

        const bCourses = await db
            .select({
                id: bundleCourses.id,
                courseId: bundleCourses.courseId,
                orderIndex: bundleCourses.orderIndex,
                courseTitle: courses.title,
                courseSlug: courses.slug,
                coursePrice: courses.price,
                courseThumbnail: courses.thumbnailUrl,
            })
            .from(bundleCourses)
            .innerJoin(courses, eq(bundleCourses.courseId, courses.id))
            .where(eq(bundleCourses.bundleId, id))
            .orderBy(asc(bundleCourses.orderIndex));

        return NextResponse.json({ bundle: { ...bundle, courses: bCourses } });
    } catch (error) {
        logError(error, { action: 'admin.bundles.id.fetch_failed' });
        return NextResponse.json({ error: 'เกิดข้อผิดพลาด' }, { status: 500 });
    }
}

// PUT /api/admin/bundles/[id] - Update bundle
export async function PUT(request: Request, { params }: Props) {
    try {
        const authResult = await requireAdmin();
        if (authResult instanceof NextResponse) return authResult;
        const { session } = authResult;

        const { id } = await params;
        const [existing] = await db.select().from(bundles).where(eq(bundles.id, id)).limit(1);

        if (!existing) {
            return NextResponse.json({ error: 'ไม่พบ Bundle' }, { status: 404 });
        }

        const parsed = adminBundleMutationSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
            return NextResponse.json({ error: 'Invalid bundle data' }, { status: 400 });
        }
        const { title, description, price, status, thumbnailUrl, slug, courseIds } = parsed.data;

        const sanitizedSlug = slug ? sanitizeBundleSlug(slug) : '';

        await updateBundleWithIntegrity({
            actorId: session.user.id,
            bundleId: id,
            input: {
                title,
                slug: sanitizedSlug || existing.slug,
                description: description || null,
                price,
                status,
                thumbnailUrl: thumbnailUrl || null,
                courseIds,
            },
            auditContext: await getAuditContext(),
        });

        revalidateBundleCatalog();

        return NextResponse.json({ message: 'อัปเดต Bundle สำเร็จ' });
    } catch (error) {
        if (error instanceof BundleMutationError) {
            return NextResponse.json({
                error: error.code,
                blockingCourseIds: error.blockingCourseIds,
            }, { status: error.status });
        }
        logError(error, { action: 'admin.bundles.id.update_failed' });
        return NextResponse.json({ error: 'เกิดข้อผิดพลาด' }, { status: 500 });
    }
}

// DELETE /api/admin/bundles/[id] - Archive bundle (preserves historical payment/receipt integrity)
export async function DELETE(_request: Request, { params }: Props) {
    try {
        const authResult = await requireAdmin();
        if (authResult instanceof NextResponse) return authResult;
        const { session } = authResult;

        const { id } = await params;
        const [existing] = await db
            .select({ id: bundles.id, title: bundles.title, status: bundles.status })
            .from(bundles)
            .where(eq(bundles.id, id))
            .limit(1);

        if (!existing) {
            return NextResponse.json({ error: 'ไม่พบ Bundle' }, { status: 404 });
        }

        const auditContext = await getAuditContext();
        await db.transaction(async (tx) => {
            await tx
                .update(bundles)
                .set({ status: 'archived', updatedAt: new Date() })
                .where(eq(bundles.id, id));

            await tx.insert(auditLogs).values(createAuditLogValues({
                userId: session.user.id,
                action: 'update',
                entityType: 'bundle',
                entityId: id,
                oldValue: `status: ${existing.status}; title: ${existing.title}`,
                newValue: 'status: archived',
            }, auditContext));
        });

        revalidateBundleCatalog();

        return NextResponse.json({ message: 'เก็บชุดคอร์สเข้าคลังสำเร็จ' });
    } catch (error) {
        logError(error, { action: 'admin.bundles.id.delete_failed' });
        return NextResponse.json({ error: 'เกิดข้อผิดพลาด' }, { status: 500 });
    }
}

