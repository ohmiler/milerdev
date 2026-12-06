import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logError } from '@/lib/error-handler';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { certificates, users } from '@/lib/db/schema';
import { and, desc, eq, isNotNull, isNull, like, or, sql } from 'drizzle-orm';
import { CertificateNotFoundError, issueCertificate } from '@/lib/certificates/issuance';
import { logAudit } from '@/lib/auditLog';

const listCertificatesQuerySchema = z.object({
  search: z.string().trim().max(200).default(''),
  status: z.enum(['all', 'active', 'revoked']).default('all'),
  userId: z.string().trim().min(1).max(36).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const issueCertificateSchema = z.object({
  userId: z.string().trim().min(1).max(36),
  courseId: z.string().trim().min(1).max(36),
}).strict();

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

// GET /api/admin/certificates - List certificates with bounded pagination
export async function GET(request: Request) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    const { searchParams } = new URL(request.url);
    const parsedQuery = listCertificatesQuerySchema.safeParse({
      search: searchParams.get('search') ?? undefined,
      status: searchParams.get('status') || undefined,
      userId: searchParams.get('userId') || undefined,
      page: searchParams.get('page') || undefined,
      limit: searchParams.get('limit') || undefined,
    });
    if (!parsedQuery.success) {
      return NextResponse.json({ error: 'พารามิเตอร์ไม่ถูกต้อง' }, { status: 400 });
    }

    const { search, status, userId, page, limit } = parsedQuery.data;
    const offset = (page - 1) * limit;

    const conditions = [];
    if (search) {
      const pattern = `%${escapeLike(search)}%`;
      conditions.push(
        or(
          like(certificates.recipientName, pattern),
          like(certificates.certificateCode, pattern),
          like(certificates.courseTitle, pattern),
        )!,
      );
    }
    if (userId) {
      conditions.push(eq(certificates.userId, userId));
    }
    if (status === 'active') {
      conditions.push(isNull(certificates.revokedAt));
    } else if (status === 'revoked') {
      conditions.push(isNotNull(certificates.revokedAt));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [allCerts, totalCountResult] = await Promise.all([
      db
        .select({
          id: certificates.id,
          certificateCode: certificates.certificateCode,
          recipientName: certificates.recipientName,
          courseTitle: certificates.courseTitle,
          completedAt: certificates.completedAt,
          issuedAt: certificates.issuedAt,
          revokedAt: certificates.revokedAt,
          revokedReason: certificates.revokedReason,
          userId: certificates.userId,
          courseId: certificates.courseId,
          userEmail: users.email,
        })
        .from(certificates)
        .leftJoin(users, eq(certificates.userId, users.id))
        .where(whereClause)
        .orderBy(desc(certificates.issuedAt))
        .limit(limit)
        .offset(offset),
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(certificates)
        .where(whereClause),
    ]);

    const total = Number(totalCountResult[0]?.count ?? 0);

    return NextResponse.json({
      certificates: allCerts,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.certificates.fetch_failed' });
    return NextResponse.json({ error: 'เกิดข้อผิดพลาด' }, { status: 500 });
  }
}

// POST /api/admin/certificates - Manually issue a certificate
export async function POST(request: Request) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;
    const { session } = authResult;

    const parsedBody = issueCertificateSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsedBody.success) {
      return NextResponse.json({ error: 'กรุณาระบุผู้ใช้และคอร์ส' }, { status: 400 });
    }
    const { userId, courseId } = parsedBody.data;

    const { certificate, isNew } = await issueCertificate(userId, courseId);

    if (isNew) {
      await logAudit({ userId: session.user.id, action: 'create', entityType: 'certificate', entityId: certificate.id, newValue: `user: ${userId}, course: ${courseId}` });
    }

    return NextResponse.json({
      message: isNew ? 'ออกใบรับรองสำเร็จ' : 'ผู้เรียนมีใบรับรองอยู่แล้ว',
      certificate,
      isNew,
    }, { status: isNew ? 201 : 200 });
  } catch (error) {
    if (error instanceof CertificateNotFoundError) {
      return NextResponse.json(
        { error: error.entity === 'user' ? 'ไม่พบผู้ใช้' : 'ไม่พบคอร์ส' },
        { status: 404 },
      );
    }
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.certificates.issue_failed' });
    return NextResponse.json({ error: 'เกิดข้อผิดพลาด' }, { status: 500 });
  }
}

