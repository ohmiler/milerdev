import {
  certificates,
  courses,
  payments,
  type Certificate,
  type Course,
  type Payment,
} from '@/lib/db/schema';

/**
 * Explicit column projections for tables undergoing zero-downtime column removal.
 *
 * Drizzle expands `.select()` without arguments and unqualified relational queries
 * into every column declared in `schema.ts`. Selecting only active columns lets this
 * deploy stop reading deprecated columns before a later deploy drops them in MySQL.
 */
export const activeCourseColumns = {
  id: courses.id,
  title: courses.title,
  slug: courses.slug,
  description: courses.description,
  thumbnailUrl: courses.thumbnailUrl,
  price: courses.price,
  status: courses.status,
  instructorId: courses.instructorId,
  previewVideoUrl: courses.previewVideoUrl,
  promoPrice: courses.promoPrice,
  promoStartsAt: courses.promoStartsAt,
  promoEndsAt: courses.promoEndsAt,
  summary: courses.summary,
  learningOutcomes: courses.learningOutcomes,
  targetAudience: courses.targetAudience,
  prerequisites: courses.prerequisites,
  prerequisiteCourseId: courses.prerequisiteCourseId,
  createdAt: courses.createdAt,
  updatedAt: courses.updatedAt,
} as const;

export const activeCertificateColumns = {
  id: certificates.id,
  userId: certificates.userId,
  courseId: certificates.courseId,
  certificateCode: certificates.certificateCode,
  recipientName: certificates.recipientName,
  courseTitle: certificates.courseTitle,
  completedAt: certificates.completedAt,
  issuedAt: certificates.issuedAt,
  revokedAt: certificates.revokedAt,
  revokedReason: certificates.revokedReason,
} as const;

export const activePaymentColumns = {
  id: payments.id,
  userId: payments.userId,
  courseId: payments.courseId,
  bundleId: payments.bundleId,
  amount: payments.amount,
  currency: payments.currency,
  method: payments.method,
  stripePaymentId: payments.stripePaymentId,
  slipUrl: payments.slipUrl,
  promptpayTransRef: payments.promptpayTransRef,
  itemTitle: payments.itemTitle,
  status: payments.status,
  retryCount: payments.retryCount,
  lastRetryAt: payments.lastRetryAt,
  createdAt: payments.createdAt,
} as const;

export type ActiveCourse = Omit<
  Course,
  'certificateColor' | 'certificateHeaderImage' | 'certificateBadge'
>;

export type ActiveCertificate = Omit<
  Certificate,
  'certificateTheme' | 'certificateHeaderImage'
>;

export type ActivePayment = Omit<
  Payment,
  'couponId' | 'attributedExposureId'
>;
