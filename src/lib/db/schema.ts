import { mysqlTable, varchar, char, text, int, decimal, datetime, boolean, json, uniqueIndex, index, type AnyMySqlColumn } from 'drizzle-orm/mysql-core';
import { relations } from 'drizzle-orm';
import { createId } from '@paralleldrive/cuid2';

// =====================
// USERS TABLE
// =====================
export type InstructorProfileLink = { label: string; url: string };

export const users = mysqlTable('users', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    email: varchar('email', { length: 255 }).notNull().unique(),
    passwordHash: varchar('password_hash', { length: 255 }),
    name: varchar('name', { length: 255 }),
    avatarUrl: text('avatar_url'),
    role: varchar('role', { length: 20, enum: ['student', 'instructor', 'admin'] }).default('student').notNull(),
    // Public instructor profile, shown on the course page of a course this user teaches (ADR 0005, Phase 2).
    headline: varchar('headline', { length: 160 }),
    bio: text('bio'),
    profileLinks: json('profile_links').$type<InstructorProfileLink[]>(),
    sessionVersion: int('session_version').default(0).notNull(),
    deactivatedAt: datetime('deactivated_at'),
    emailVerified: boolean('email_verified').default(false).notNull(),
    emailVerifiedAt: datetime('email_verified_at'),
    resetToken: varchar('reset_token', { length: 255 }),
    resetExpires: datetime('reset_expires'),
    createdAt: datetime('created_at').$defaultFn(() => new Date()),
    updatedAt: datetime('updated_at').$defaultFn(() => new Date()),
}, (table) => [
    index('idx_users_deactivated_at').on(table.deactivatedAt),
    index('idx_users_reset_token').on(table.resetToken),
    index('idx_users_created_at').on(table.createdAt),
]);

export const usersRelations = relations(users, ({ many }) => ({
    enrollments: many(enrollments),
    payments: many(payments),
    lessonProgress: many(lessonProgress),
    accounts: many(accounts),
    authSessions: many(authSessions),
}));

// =====================
// Pending requests have no credentials, session, user or enrollment.
// =====================
export const emailRegistrations = mysqlTable('email_registrations', {
    tokenHash: char('token_hash', { length: 64 }).primaryKey(),
    email: varchar('email', { length: 255 }).notNull(),
    returnTo: varchar('return_to', { length: 2048 }).notNull(),
    expiresAt: datetime('expires_at').notNull(),
}, (table) => [
    index('idx_email_registrations_email').on(table.email),
    index('idx_email_registrations_expiry').on(table.expiresAt),
]);

// ACCOUNTS TABLE (OAuth — NextAuth / Better Auth)
// =====================
export const accounts = mysqlTable('accounts', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    userId: varchar('userId', { length: 36 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
    type: varchar('type', { length: 255 }).default('oauth').notNull(),
    provider: varchar('provider', { length: 255 }).notNull(),
    providerAccountId: varchar('providerAccountId', { length: 255 }).notNull(),
    refresh_token: text('refresh_token'),
    access_token: text('access_token'),
    expires_at: int('expires_at'),
    token_type: varchar('token_type', { length: 255 }),
    scope: varchar('scope', { length: 255 }),
    id_token: text('id_token'),
    session_state: varchar('session_state', { length: 255 }),
    accessTokenExpiresAt: datetime('access_token_expires_at'),
    refreshTokenExpiresAt: datetime('refresh_token_expires_at'),
    password: varchar('password', { length: 255 }),
    createdAt: datetime('created_at').$defaultFn(() => new Date()),
    updatedAt: datetime('updated_at').$defaultFn(() => new Date()),
}, (table) => [
    uniqueIndex('uq_accounts_provider_identity').on(table.provider, table.providerAccountId),
]);

export const accountsRelations = relations(accounts, ({ one }) => ({
    user: one(users, {
        fields: [accounts.userId],
        references: [users.id],
    }),
}));

// =====================
// AUTH SESSIONS & VERIFICATIONS (Better Auth)
// =====================
export const authSessions = mysqlTable('auth_sessions', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    token: varchar('token', { length: 255 }).notNull().unique(),
    userId: varchar('user_id', { length: 36 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
    expiresAt: datetime('expires_at').notNull(),
    ipAddress: varchar('ip_address', { length: 45 }),
    userAgent: text('user_agent'),
    createdAt: datetime('created_at').$defaultFn(() => new Date()).notNull(),
    updatedAt: datetime('updated_at').$defaultFn(() => new Date()).notNull(),
}, (table) => [
    index('idx_auth_sessions_user_id').on(table.userId),
    index('idx_auth_sessions_expires_at').on(table.expiresAt),
]);

export const authSessionsRelations = relations(authSessions, ({ one }) => ({
    user: one(users, {
        fields: [authSessions.userId],
        references: [users.id],
    }),
}));

export const authVerifications = mysqlTable('auth_verifications', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    identifier: varchar('identifier', { length: 255 }).notNull(),
    value: text('value').notNull(),
    expiresAt: datetime('expires_at').notNull(),
    createdAt: datetime('created_at').$defaultFn(() => new Date()),
    updatedAt: datetime('updated_at').$defaultFn(() => new Date()),
}, (table) => [
    index('idx_auth_verifications_identifier').on(table.identifier),
    index('idx_auth_verifications_expires_at').on(table.expiresAt),
]);

// =====================
// COURSES TABLE
// =====================
export const courses = mysqlTable('courses', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    title: varchar('title', { length: 255 }).notNull(),
    slug: varchar('slug', { length: 255 }).notNull().unique(),
    description: text('description'),
    thumbnailUrl: text('thumbnail_url'),
    price: decimal('price', { precision: 10, scale: 2 }).notNull().default('0'),
    status: varchar('status', { length: 20, enum: ['draft', 'published', 'archived'] }).default('draft').notNull(),
    instructorId: varchar('instructor_id', { length: 36 }).references(() => users.id),
    previewVideoUrl: text('preview_video_url'),
    promoPrice: decimal('promo_price', { precision: 10, scale: 2 }),
    promoStartsAt: datetime('promo_starts_at'),
    promoEndsAt: datetime('promo_ends_at'),
    // Structured course content authored in admin (ADR 0005, Phase 2). Each is optional; the page
    // shows a group only when it has content, and never derives these from the rich description.
    summary: varchar('summary', { length: 300 }),
    learningOutcomes: json('learning_outcomes').$type<string[]>(),
    targetAudience: json('target_audience').$type<string[]>(),
    prerequisites: json('prerequisites').$type<string[]>(),
    prerequisiteCourseId: varchar('prerequisite_course_id', { length: 36 })
        .references((): AnyMySqlColumn => courses.id, { onDelete: 'set null' }),
    createdAt: datetime('created_at').$defaultFn(() => new Date()),
    updatedAt: datetime('updated_at').$defaultFn(() => new Date()),
}, (table) => [
    index('idx_courses_status').on(table.status),
]);

export const coursesRelations = relations(courses, ({ one, many }) => ({
    instructor: one(users, {
        fields: [courses.instructorId],
        references: [users.id],
    }),
    lessons: many(lessons),
    sections: many(courseSections),
    enrollments: many(enrollments),
}));

// =====================
// COURSE SECTIONS TABLE
// =====================
// Sections only group lessons. lessons.order_index stays the one learning order
// across the course, so section order must agree with it.
export const courseSections = mysqlTable('course_sections', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    courseId: varchar('course_id', { length: 36 }).references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    orderIndex: int('order_index').notNull(),
    createdAt: datetime('created_at').$defaultFn(() => new Date()),
}, (table) => [
    index('idx_course_sections_course_id').on(table.courseId),
]);

export const courseSectionsRelations = relations(courseSections, ({ one, many }) => ({
    course: one(courses, {
        fields: [courseSections.courseId],
        references: [courses.id],
    }),
    lessons: many(lessons),
}));

// =====================
// LESSONS TABLE
// =====================
export const lessons = mysqlTable('lessons', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    courseId: varchar('course_id', { length: 36 }).references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    // Deleting a section must never delete its lessons (and with them, learner progress).
    sectionId: varchar('section_id', { length: 36 }).references(() => courseSections.id, { onDelete: 'set null' }),
    title: varchar('title', { length: 255 }).notNull(),
    content: text('content'),
    videoUrl: text('video_url'),
    videoDuration: int('video_duration').default(0),
    orderIndex: int('order_index').notNull(),
    isFreePreview: boolean('is_free_preview').default(false),
    createdAt: datetime('created_at').$defaultFn(() => new Date()),
}, (table) => [
    index('idx_lessons_course_id').on(table.courseId),
    index('idx_lessons_section_id').on(table.sectionId),
]);

export const lessonsRelations = relations(lessons, ({ one, many }) => ({
    course: one(courses, {
        fields: [lessons.courseId],
        references: [courses.id],
    }),
    section: one(courseSections, {
        fields: [lessons.sectionId],
        references: [courseSections.id],
    }),
    progress: many(lessonProgress),
}));

// =====================
// ENROLLMENTS TABLE
// =====================
export const enrollments = mysqlTable('enrollments', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    userId: varchar('user_id', { length: 36 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
    courseId: varchar('course_id', { length: 36 }).references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    enrolledAt: datetime('enrolled_at').$defaultFn(() => new Date()),
    progressPercent: int('progress_percent').default(0),
    completedAt: datetime('completed_at'),
    // Set when an admin withdraws access. The row, progress and certificate stay; only an admin clears it.
    revokedAt: datetime('revoked_at'),
}, (table) => [
    uniqueIndex('uq_enrollment_user_course').on(table.userId, table.courseId),
    index('idx_enrollments_enrolled_at').on(table.enrolledAt),
]);

export const enrollmentsRelations = relations(enrollments, ({ one }) => ({
    user: one(users, {
        fields: [enrollments.userId],
        references: [users.id],
    }),
    course: one(courses, {
        fields: [enrollments.courseId],
        references: [courses.id],
    }),
}));

// =====================
// LESSON PROGRESS TABLE
// =====================
export const lessonProgress = mysqlTable('lesson_progress', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    userId: varchar('user_id', { length: 36 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
    lessonId: varchar('lesson_id', { length: 36 }).references(() => lessons.id, { onDelete: 'cascade' }).notNull(),
    completed: boolean('completed').default(false),
    watchTimeSeconds: int('watch_time_seconds').default(0),
    lastWatchedAt: datetime('last_watched_at'),
}, (table) => [
    uniqueIndex('uq_lesson_progress_user_lesson').on(table.userId, table.lessonId),
    index('idx_lesson_progress_user_id').on(table.userId),
    index('idx_lesson_progress_lesson_id').on(table.lessonId),
]);

export const lessonProgressRelations = relations(lessonProgress, ({ one }) => ({
    user: one(users, {
        fields: [lessonProgress.userId],
        references: [users.id],
    }),
    lesson: one(lessons, {
        fields: [lessonProgress.lessonId],
        references: [lessons.id],
    }),
}));

// =====================
// PAYMENTS TABLE
// =====================
export const payments = mysqlTable('payments', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    userId: varchar('user_id', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    courseId: varchar('course_id', { length: 36 }).references(() => courses.id, { onDelete: 'set null' }),
    bundleId: varchar('bundle_id', { length: 36 }).references(() => bundles.id, { onDelete: 'set null' }),
    amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
    currency: varchar('currency', { length: 10 }).default('THB').notNull(),
    method: varchar('method', { length: 20, enum: ['stripe', 'promptpay', 'bank_transfer'] }).notNull(),
    stripePaymentId: varchar('stripe_payment_id', { length: 255 }),
    slipUrl: text('slip_url'),
    promptpayTransRef: varchar('promptpay_trans_ref', { length: 255 }),
    itemTitle: varchar('item_title', { length: 255 }),
    status: varchar('status', { length: 20, enum: ['pending', 'completed', 'failed', 'refunded', 'verifying'] }).default('pending').notNull(),
    retryCount: int('retry_count').default(0),
    lastRetryAt: datetime('last_retry_at'),
    createdAt: datetime('created_at').$defaultFn(() => new Date()),
}, (table) => [
    index('idx_payments_user_id').on(table.userId),
    index('idx_payments_created_at').on(table.createdAt),
    index('idx_payments_status').on(table.status),
    uniqueIndex('uq_payments_promptpay_trans_ref').on(table.promptpayTransRef),
    uniqueIndex('uq_payments_stripe_payment_id').on(table.stripePaymentId),
]);

export const paymentsRelations = relations(payments, ({ one, many }) => ({
    user: one(users, {
        fields: [payments.userId],
        references: [users.id],
    }),
    course: one(courses, {
        fields: [payments.courseId],
        references: [courses.id],
    }),
    bundle: one(bundles, {
        fields: [payments.bundleId],
        references: [bundles.id],
    }),
    stripeEvents: many(stripeEvents),
}));

// =====================
// PAYMENT COURSE GRANTS TABLE
// =====================
// The courses a bundle payment granted, recorded when it grants them. A refund revokes these,
// not the bundle's current membership, which can change or disappear after the sale.
export const paymentCourseGrants = mysqlTable('payment_course_grants', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    paymentId: varchar('payment_id', { length: 36 }).references(() => payments.id, { onDelete: 'cascade' }).notNull(),
    courseId: varchar('course_id', { length: 36 }).references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    createdAt: datetime('created_at').$defaultFn(() => new Date()),
}, (table) => [
    uniqueIndex('uq_payment_course_grants_payment_course').on(table.paymentId, table.courseId),
    index('idx_payment_course_grants_course_id').on(table.courseId),
]);

// =====================
// AUTH RATE LIMIT BUCKETS
// =====================
export const rateLimitBuckets = mysqlTable('rate_limit_buckets', {
    keyHash: char('key_hash', { length: 64 }).primaryKey(),
    count: int('count').notNull(),
    resetAt: datetime('reset_at', { fsp: 3 }).notNull(),
}, (table) => [
    index('idx_rate_limit_buckets_reset_at').on(table.resetAt),
]);

// =====================
// REVOKED SESSIONS TABLE
// =====================
export const revokedSessions = mysqlTable('revoked_sessions', {
    sessionId: varchar('session_id', { length: 64 }).primaryKey(),
    userId: varchar('user_id', { length: 128 }).notNull(),
    expiresAt: datetime('expires_at', { mode: 'date', fsp: 3 }).notNull(),
    revokedAt: datetime('revoked_at', { mode: 'date', fsp: 3 }).notNull(),
}, (table) => [
    index('idx_revoked_sessions_expires_at').on(table.expiresAt),
    index('idx_revoked_sessions_user_id').on(table.userId),
]);

// =====================
// STRIPE EVENTS TABLE
// =====================
export const stripeEvents = mysqlTable('stripe_events', {
    id: varchar('id', { length: 255 }).primaryKey(),
    type: varchar('type', { length: 100 }).notNull(),
    paymentId: varchar('payment_id', { length: 36 }).references(() => payments.id, { onDelete: 'set null' }),
    processedAt: datetime('processed_at'),
    createdAt: datetime('created_at').$defaultFn(() => new Date()),
}, (table) => [
    index('idx_stripe_events_payment_id').on(table.paymentId),
    index('idx_stripe_events_type').on(table.type),
]);

export const stripeEventsRelations = relations(stripeEvents, ({ one }) => ({
    payment: one(payments, {
        fields: [stripeEvents.paymentId],
        references: [payments.id],
    }),
}));

// =====================
// AUDIT LOGS TABLE
// =====================
export const auditLogs = mysqlTable('audit_logs', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    userId: varchar('user_id', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    action: varchar('action', { length: 50 }).notNull(),
    entityType: varchar('entity_type', { length: 50 }).notNull(),
    entityId: varchar('entity_id', { length: 36 }),
    oldValue: text('old_value'),
    newValue: text('new_value'),
    ipAddress: varchar('ip_address', { length: 45 }),
    userAgent: text('user_agent'),
    createdAt: datetime('created_at').$defaultFn(() => new Date()),
}, (table) => [
    index('idx_audit_logs_created_at').on(table.createdAt),
    index('idx_audit_logs_action').on(table.action),
    index('idx_audit_logs_entity').on(table.entityType, table.entityId),
]);

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
    user: one(users, {
        fields: [auditLogs.userId],
        references: [users.id],
    }),
}));

// =====================
// COURSE TAGS TABLE
// =====================
export const tags = mysqlTable('tags', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    name: varchar('name', { length: 100 }).notNull().unique(),
    slug: varchar('slug', { length: 100 }).notNull().unique(),
    createdAt: datetime('created_at').$defaultFn(() => new Date()),
});

export const courseTags = mysqlTable('course_tags', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    courseId: varchar('course_id', { length: 36 }).references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    tagId: varchar('tag_id', { length: 36 }).references(() => tags.id, { onDelete: 'cascade' }).notNull(),
});

export const tagsRelations = relations(tags, ({ many }) => ({
    courseTags: many(courseTags),
}));

export const courseTagsRelations = relations(courseTags, ({ one }) => ({
    course: one(courses, {
        fields: [courseTags.courseId],
        references: [courses.id],
    }),
    tag: one(tags, {
        fields: [courseTags.tagId],
        references: [tags.id],
    }),
}));

// =====================
// REVIEWS TABLE
// =====================
export const reviews = mysqlTable('reviews', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    userId: varchar('user_id', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    courseId: varchar('course_id', { length: 36 }).references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    rating: int('rating').notNull(),
    comment: text('comment'),
    displayName: varchar('display_name', { length: 255 }),
    isVerified: boolean('is_verified').default(false),
    isHidden: boolean('is_hidden').default(false),
    createdAt: datetime('created_at').$defaultFn(() => new Date()),
    updatedAt: datetime('updated_at').$defaultFn(() => new Date()),
}, (table) => [
    index('idx_reviews_course_hidden').on(table.courseId, table.isHidden),
    uniqueIndex('uq_reviews_user_course').on(table.userId, table.courseId),
]);

export const reviewsRelations = relations(reviews, ({ one }) => ({
    user: one(users, {
        fields: [reviews.userId],
        references: [users.id],
    }),
    course: one(courses, {
        fields: [reviews.courseId],
        references: [courses.id],
    }),
}));

// =====================
// BUNDLES TABLE
// =====================
export const bundles = mysqlTable('bundles', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    title: varchar('title', { length: 255 }).notNull(),
    slug: varchar('slug', { length: 255 }).notNull().unique(),
    description: text('description'),
    thumbnailUrl: text('thumbnail_url'),
    price: decimal('price', { precision: 10, scale: 2 }).notNull(),
    status: varchar('status', { length: 20, enum: ['draft', 'published', 'archived'] }).default('draft').notNull(),
    createdAt: datetime('created_at').$defaultFn(() => new Date()),
    updatedAt: datetime('updated_at').$defaultFn(() => new Date()),
});

export const bundleCourses = mysqlTable('bundle_courses', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    bundleId: varchar('bundle_id', { length: 36 }).references(() => bundles.id, { onDelete: 'cascade' }).notNull(),
    courseId: varchar('course_id', { length: 36 }).references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    orderIndex: int('order_index').default(0),
}, (table) => [
    index('idx_bundle_courses_bundle_id').on(table.bundleId),
]);

export const bundlesRelations = relations(bundles, ({ many }) => ({
    bundleCourses: many(bundleCourses),
}));

export const bundleCoursesRelations = relations(bundleCourses, ({ one }) => ({
    bundle: one(bundles, {
        fields: [bundleCourses.bundleId],
        references: [bundles.id],
    }),
    course: one(courses, {
        fields: [bundleCourses.courseId],
        references: [courses.id],
    }),
}));

// =====================
// CERTIFICATES TABLE
// =====================
export const certificates = mysqlTable('certificates', {
    id: varchar('id', { length: 36 }).primaryKey().$defaultFn(() => createId()),
    userId: varchar('user_id', { length: 36 }).references(() => users.id, { onDelete: 'cascade' }).notNull(),
    courseId: varchar('course_id', { length: 36 }).references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    certificateCode: varchar('certificate_code', { length: 20 }).notNull().unique(),
    recipientName: varchar('recipient_name', { length: 255 }).notNull(),
    courseTitle: varchar('course_title', { length: 255 }).notNull(),
    completedAt: datetime('completed_at').notNull(),
    issuedAt: datetime('issued_at').$defaultFn(() => new Date()),
    revokedAt: datetime('revoked_at'),
    revokedReason: text('revoked_reason'),
}, (table) => [
    index('idx_certificates_user_id').on(table.userId),
    uniqueIndex('uq_certificates_user_course').on(table.userId, table.courseId),
]);

export const certificatesRelations = relations(certificates, ({ one }) => ({
    user: one(users, {
        fields: [certificates.userId],
        references: [users.id],
    }),
    course: one(courses, {
        fields: [certificates.courseId],
        references: [courses.id],
    }),
}));

// =====================
// TYPE EXPORTS
// =====================
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Course = typeof courses.$inferSelect;
export type NewCourse = typeof courses.$inferInsert;
export type Lesson = typeof lessons.$inferSelect;
export type NewLesson = typeof lessons.$inferInsert;
export type CourseSection = typeof courseSections.$inferSelect;
export type NewCourseSection = typeof courseSections.$inferInsert;
export type Enrollment = typeof enrollments.$inferSelect;
export type NewEnrollment = typeof enrollments.$inferInsert;
export type LessonProgress = typeof lessonProgress.$inferSelect;
export type NewLessonProgress = typeof lessonProgress.$inferInsert;
export type Payment = typeof payments.$inferSelect;
export type NewPayment = typeof payments.$inferInsert;
export type StripeEvent = typeof stripeEvents.$inferSelect;
export type NewStripeEvent = typeof stripeEvents.$inferInsert;
export type Tag = typeof tags.$inferSelect;
export type NewTag = typeof tags.$inferInsert;
export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;
export type Review = typeof reviews.$inferSelect;
export type NewReview = typeof reviews.$inferInsert;
export type Certificate = typeof certificates.$inferSelect;
export type NewCertificate = typeof certificates.$inferInsert;
export type Bundle = typeof bundles.$inferSelect;
export type NewBundle = typeof bundles.$inferInsert;
export type BundleCourse = typeof bundleCourses.$inferSelect;
export type NewBundleCourse = typeof bundleCourses.$inferInsert;
export type RateLimitBucket = typeof rateLimitBuckets.$inferSelect;
export type RevokedSession = typeof revokedSessions.$inferSelect;
export type NewRevokedSession = typeof revokedSessions.$inferInsert;
export type AuthSession = typeof authSessions.$inferSelect;
export type NewAuthSession = typeof authSessions.$inferInsert;
export type AuthVerification = typeof authVerifications.$inferSelect;
export type NewAuthVerification = typeof authVerifications.$inferInsert;
