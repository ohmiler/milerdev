import { NextResponse } from 'next/server';
import { logError } from '@/lib/error-handler';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { certificates, users } from '@/lib/db/schema';
import { eq, desc, sql } from 'drizzle-orm';
import { CertificateNotFoundError, issueCertificate } from '@/lib/certificates/issuance';
import { logAudit } from '@/lib/auditLog';

// GET /api/admin/certificates - List all certificates
export async function GET(request: Request) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';
    const status = searchParams.get('status') || 'all';
    // One learner's certificates, for the learner detail page.
    const userId = searchParams.get('userId');

    const conditions = [];
    if (search) {
      conditions.push(
        sql`(${certificates.recipientName} LIKE ${'%' + search + '%'} OR ${certificates.certificateCode} LIKE ${'%' + search + '%'} OR ${certificates.courseTitle} LIKE ${'%' + search + '%'})`
      );
    }
    if (userId) {
      conditions.push(sql`${certificates.userId} = ${userId}`);
    }
    if (status === 'active') {
      conditions.push(sql`${certificates.revokedAt} IS NULL`);
    } else if (status === 'revoked') {
      conditions.push(sql`${certificates.revokedAt} IS NOT NULL`);
    }

    const whereClause = conditions.length > 0 ? sql.join(conditions, sql` AND `) : undefined;

    const allCerts = await db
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
      .orderBy(desc(certificates.issuedAt));

    return NextResponse.json({ certificates: allCerts });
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

    const { userId, courseId } = await request.json();

    if (!userId || !courseId) {
      return NextResponse.json({ error: 'กรุณาระบุผู้ใช้และคอร์ส' }, { status: 400 });
    }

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

