import { NextResponse } from 'next/server';
import { z } from 'zod';

import { auth } from '@/lib/auth';
import { readOwnedBundleCourseIds } from '@/lib/bundles/bundle-detail';
import { logError } from '@/lib/error-handler';

const PRIVATE = { headers: { 'Cache-Control': 'private, no-store' } };
const bundleIdSchema = z.string().trim().min(1).max(36);

// GET /api/bundles/[id]/ownership - The bundle's courses the signed-in member already has (ADR 0029).
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401, ...PRIVATE });

    const bundleId = bundleIdSchema.safeParse((await params).id);
    if (!bundleId.success) return NextResponse.json({ error: 'ข้อมูลรายการไม่ถูกต้อง' }, { status: 400, ...PRIVATE });

    const ownedCourseIds = await readOwnedBundleCourseIds(session.user.id, bundleId.data);
    return NextResponse.json({ ownedCourseIds }, PRIVATE);
  } catch (error) {
    logError(error, { action: 'bundles.ownership.fetch_failed' });
    return NextResponse.json({ error: 'ยังตรวจสอบสิทธิ์เรียนไม่ได้ กรุณาลองใหม่' }, { status: 500, ...PRIVATE });
  }
}
