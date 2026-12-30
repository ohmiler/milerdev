import 'server-only';

import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '@/lib/db';
import { bundleCourses, bundles, courses, enrollments, paymentCourseGrants, payments } from '@/lib/db/schema';
import { derivePaymentPresentation, type PaymentPresentation } from '@/lib/commerce/payment-presentation';
import { assertPromptPayIntentClaim } from '@/lib/commerce/promptpay-intent';

export type PaymentRecord = { id: string; presentation: PaymentPresentation; canSubmitSlip: boolean };
const contact = { kind: 'contact', label: 'ติดต่อพร้อมเลขอ้างอิง', href: 'mailto:milerdev.official@gmail.com' } as const;

/** Owner-scoped facts and recovery policy shared by history, returns and slip resumption. */
export async function loadPaymentRecords(userId: string): Promise<PaymentRecord[]> {
  const rows = await db.select({
    id: payments.id, userId: payments.userId, courseId: payments.courseId, bundleId: payments.bundleId,
    itemTitle: payments.itemTitle, amount: payments.amount, currency: payments.currency,
    method: payments.method, status: payments.status, promptpayTransRef: payments.promptpayTransRef, createdAt: payments.createdAt,
    courseSlug: courses.slug, bundleSlug: bundles.slug,
  }).from(payments)
    .leftJoin(courses, eq(payments.courseId, courses.id))
    .leftJoin(bundles, eq(payments.bundleId, bundles.id))
    .where(eq(payments.userId, userId)).orderBy(desc(payments.createdAt), desc(payments.id));
  if (!rows.length) return [];
  const bundleIds = [...new Set(rows.flatMap((row) => row.bundleId ? [row.bundleId] : []))];
  const grantLookupPaymentIds = rows
    .filter((row) => row.bundleId !== null || row.courseId === null)
    .map((row) => row.id);
  const [owned, included, recordedGrantRows] = await Promise.all([
    db.select({ courseId: enrollments.courseId, revokedAt: enrollments.revokedAt }).from(enrollments).where(eq(enrollments.userId, userId)),
    bundleIds.length ? db.select({ bundleId: bundleCourses.bundleId, courseId: bundleCourses.courseId })
      .from(bundleCourses).where(inArray(bundleCourses.bundleId, bundleIds)) : Promise.resolve([]),
    grantLookupPaymentIds.length ? db.select({ paymentId: paymentCourseGrants.paymentId, courseId: paymentCourseGrants.courseId })
      .from(paymentCourseGrants).where(inArray(paymentCourseGrants.paymentId, grantLookupPaymentIds)) : Promise.resolve([]),
  ]);
  const ownedIds = new Set(owned.flatMap((row) => (row.revokedAt ? [] : [row.courseId])));
  const revokedIds = new Set(owned.flatMap((row) => (row.revokedAt ? [row.courseId] : [])));
  const grantsByPaymentId = new Map<string, string[]>();
  for (const row of recordedGrantRows) {
    const existing = grantsByPaymentId.get(row.paymentId);
    if (existing) {
      if (!existing.includes(row.courseId)) existing.push(row.courseId);
    } else {
      grantsByPaymentId.set(row.paymentId, [row.courseId]);
    }
  }
  const now = new Date();
  return rows.map((attempt, index) => {
    const recordedGrants = grantsByPaymentId.get(attempt.id) ?? [];
    const historicalDeletedBundle = !attempt.bundleId && !attempt.courseId && recordedGrants.length > 0;
    const type = attempt.bundleId || historicalDeletedBundle ? 'bundle' : 'course';
    const id = attempt.bundleId ?? attempt.courseId ?? '';
    const slug = type === 'bundle' ? attempt.bundleSlug : attempt.courseSlug;
    const courseIds = type === 'course'
      ? (attempt.courseId ? [attempt.courseId] : [])
      : (attempt.status === 'completed' || attempt.status === 'refunded') && recordedGrants.length > 0
        ? recordedGrants
        : [...new Set(included.filter((row) => row.bundleId === attempt.bundleId).map((row) => row.courseId))];
    const presentation = derivePaymentPresentation({
      kind: 'exact-attempt', ownerId: userId, expectedAttemptId: attempt.id, attempt,
      historicalDeletedBundle,
      target: { type, id, title: '', href: slug ? `/${type === 'course' ? 'courses' : 'bundles'}/${slug}` : '/dashboard/payments' },
      // An empty/deleted bundle never implies access readiness.
      access: { enrolledCount: courseIds.filter((courseId) => ownedIds.has(courseId)).length, totalCount: Math.max(1, courseIds.length) },
    }, { now });
    const hasSameProductAttempt = (matches: (other: (typeof rows)[number], otherIndex: number) => boolean) =>
      (attempt.courseId !== null || attempt.bundleId !== null)
      && rows.some((other, otherIndex) => other.id !== attempt.id
        && other.courseId === attempt.courseId && other.bundleId === attempt.bundleId && matches(other, otherIndex));
    const settledElsewhere = hasSameProductAttempt((other) => other.status === 'completed' || other.status === 'verifying');
    const conflictingAttempt = settledElsewhere
      || hasSameProductAttempt((other, otherIndex) => other.status === 'pending' && otherIndex < index);
    let canSubmitSlip = false;
    let slipPassed = false;
    if (presentation.attempt && courseIds.length && presentation.access.state !== 'ready' && !settledElsewhere) {
      // A newer attempt that is only pending does not block this one: the buyer may have paid this one and then
      // pressed buy again, and only this one matches the amount and time of their transfer.
      try {
        const claim = assertPromptPayIntentClaim(attempt, { userId, targetType: type, now });
        slipPassed = claim.status === 'slip_passed';
        canSubmitSlip = slipPassed || claim.status === 'claimable';
      } catch { /* Only a currently eligible, owner-checked PromptPay attempt may resume. */ }
    }
    if (presentation.recovery.kind === 'restart'
      && (attempt.status !== 'failed' || presentation.access.state !== 'none' || conflictingAttempt || !slug)) {
      presentation.recovery = contact;
      presentation.payment.preventDuplicatePayment = true;
    }
    // An admin withdrew access this payment gave. It does not come back by itself, so say so
    // instead of "กำลังเปิดสิทธิ์", and send the learner to support rather than to pay again.
    if (attempt.status === 'completed' && courseIds.some((courseId) => revokedIds.has(courseId))) {
      presentation.payment = {
        ...presentation.payment,
        label: 'ชำระแล้ว · สิทธิ์ถูกระงับ',
        heading: 'ชำระแล้ว แต่สิทธิ์เรียนถูกระงับ',
        description: 'ผู้ดูแลระงับสิทธิ์เรียนจากรายการนี้ กรุณาติดต่อเราพร้อมเลขอ้างอิง อย่าชำระซ้ำ',
      };
      presentation.recovery = contact;
    }
    // Another attempt took over, so this one no longer takes a slip. Do not tell the buyer to attach one here.
    if (attempt.status === 'pending' && attempt.method === 'promptpay' && conflictingAttempt && !canSubmitSlip) {
      presentation.payment = {
        ...presentation.payment,
        label: 'มีรายการอื่นอยู่แล้ว',
        heading: 'มีรายการชำระเงินอื่นของสินค้านี้แล้ว',
        description: 'หากโอนเงินให้รายการนี้แล้ว อย่าชำระซ้ำ กรุณาติดต่อพร้อมเลขอ้างอิง',
        preventDuplicatePayment: true,
      };
    }
    if (slipPassed) {
      presentation.payment = {
        ...presentation.payment,
        label: 'สลิปผ่านแล้ว · ยังไม่ได้เปิดสิทธิ์',
        heading: 'สลิปผ่านแล้ว แต่ยังเปิดสิทธิ์เรียนไม่สำเร็จ',
        description: 'แนบสลิปเดิมแล้วกดตรวจสอบอีกครั้งเพื่อเปิดสิทธิ์เรียน อย่าโอนซ้ำ',
      };
      presentation.recovery = { kind: 'resume', label: 'แนบสลิปเดิมเพื่อเปิดสิทธิ์', href: `/dashboard/payments/${encodeURIComponent(attempt.id)}` };
    } else if (canSubmitSlip) {
      const expiresAt = presentation.attempt?.expiresAt;
      if (expiresAt && new Date(expiresAt) <= now) {
        presentation.payment.description = 'หากโอนเงินแล้วอย่าชำระซ้ำ แนบสลิปในรายการนี้ได้เลย หากยังไม่ได้โอน ให้เริ่มรายการใหม่จากหน้าสินค้า';
      }
      if (conflictingAttempt) {
        presentation.payment = {
          ...presentation.payment,
          label: 'มีรายการใหม่กว่า',
          heading: 'คุณเปิดรายการใหม่ของสินค้านี้ไว้แล้ว',
          description: 'หากโอนเงินให้รายการนี้แล้ว อย่าชำระซ้ำ แนบสลิปในรายการนี้ได้เลย',
          preventDuplicatePayment: true,
        };
      }
      presentation.recovery = { kind: 'resume', label: 'แนบสลิปในรายการเดิม', href: `/dashboard/payments/${encodeURIComponent(attempt.id)}` };
    }
    return { id: attempt.id, presentation, canSubmitSlip };
  });
}

export async function loadPaymentRecord(userId: string, paymentId: string) {
  if (!/^[a-zA-Z0-9_-]{1,36}$/.test(paymentId)) return null;
  const owned = await db.query.payments.findFirst({
    where: and(eq(payments.id, paymentId), eq(payments.userId, userId)), columns: { id: true },
  });
  if (!owned) return null;
  return (await loadPaymentRecords(userId)).find((record) => record.id === paymentId) ?? null;
}
