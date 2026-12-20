import { NextResponse } from 'next/server';
import { logError } from '@/lib/error-handler';
import { requireAdmin } from '@/lib/auth/helpers';
import { db } from '@/lib/db';
import { likeContainsSql } from '@/lib/db/compat';
import { auditLogs, users } from '@/lib/db/schema';
import { desc, eq, sql, and, gte, lte, or } from 'drizzle-orm';

// GET /api/admin/audit-logs - Get audit logs
export async function GET(request: Request) {
  try {
    const authResult = await requireAdmin();
    if (authResult instanceof NextResponse) return authResult;

    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1') || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '50') || 50));
    const entityType = searchParams.get('entityType');
    const action = searchParams.get('action');
    const search = searchParams.get('search')?.trim() || null;
    const dateFrom = searchParams.get('dateFrom');
    const dateTo = searchParams.get('dateTo');
    const offset = (page - 1) * limit;

    // Build conditions
    const conditions = [];
    
    if (entityType && entityType !== 'all') {
      conditions.push(eq(auditLogs.entityType, entityType));
    }
    
    if (action && action !== 'all') {
      conditions.push(eq(auditLogs.action, action));
    }

    if (search) {
      conditions.push(
        or(
          likeContainsSql(users.name, search),
          likeContainsSql(users.email, search),
          likeContainsSql(auditLogs.entityId, search),
        )!
      );
    }

    if (dateFrom) {
      const fromDate = new Date(dateFrom);
      if (!Number.isNaN(fromDate.getTime())) {
        conditions.push(gte(auditLogs.createdAt, fromDate));
      }
    }

    if (dateTo) {
      const toDate = new Date(dateTo);
      if (!Number.isNaN(toDate.getTime())) {
        conditions.push(lte(auditLogs.createdAt, toDate));
      }
    }

    const whereCondition = conditions.length > 0 ? and(...conditions) : undefined;

    const [logs, totalCountResult, entityTypes, actions] = await Promise.all([
      // Get logs with user info
      db
        .select({
          id: auditLogs.id,
          userId: auditLogs.userId,
          action: auditLogs.action,
          entityType: auditLogs.entityType,
          entityId: auditLogs.entityId,
          oldValue: auditLogs.oldValue,
          newValue: auditLogs.newValue,
          ipAddress: auditLogs.ipAddress,
          createdAt: auditLogs.createdAt,
          userName: users.name,
          userEmail: users.email,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.userId, users.id))
        .where(whereCondition)
        .orderBy(desc(auditLogs.createdAt))
        .limit(limit)
        .offset(offset),

      // Get total count (join users so search conditions on users.name / users.email work)
      db
        .select({ count: sql<number>`count(*)` })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.userId, users.id))
        .where(whereCondition),

      // Get distinct entity types for filter
      db
        .selectDistinct({ entityType: auditLogs.entityType })
        .from(auditLogs),

      // Get distinct actions for filter
      db
        .selectDistinct({ action: auditLogs.action })
        .from(auditLogs),
    ]);

    const totalCount = Number(totalCountResult[0]?.count ?? 0);

    return NextResponse.json({
      logs,
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
      filters: {
        entityTypes: entityTypes.map(e => e.entityType),
        actions: actions.map(a => a.action),
      },
    });
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), { action: 'admin.audit_logs.fetch_failed' });
    return NextResponse.json(
      { error: 'เกิดข้อผิดพลาด' },
      { status: 500 }
    );
  }
}

