import { sqliteTable, text, integer, uniqueIndex, index, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import { relations } from 'drizzle-orm';
import { createId } from '@paralleldrive/cuid2';

// =====================
// USERS TABLE
// =====================
export type InstructorProfileLink = { label: string; url: string };

export const users = sqliteTable('users', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    name: text('name'),
    avatarUrl: text('avatar_url'),
    role: text('role', { enum: ['student', 'instructor', 'admin'] }).default('student').notNull(),
    // Public instructor profile, shown on the course page of a course this user teaches (ADR 0005, Phase 2).
    headline: text('headline'),
    bio: text('bio'),
    profileLinks: text('profile_links', { mode: 'json' }).$type<InstructorProfileLink[]>(),
    sessionVersion: integer('session_version').default(0).notNull(),
    deactivatedAt: integer('deactivated_at', { mode: 'timestamp_ms' }),
    emailVerified: integer('email_verified', { mode: 'boolean' }).default(false).notNull(),
    emailVerifiedAt: integer('email_verified_at', { mode: 'timestamp_ms' }),
    resetToken: text('reset_token'),
    resetExpires: integer('reset_expires', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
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
export const emailRegistrations = sqliteTable('email_registrations', {
    tokenHash: text('token_hash').primaryKey(),
    email: text('email').notNull(),
    returnTo: text('return_to').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
}, (table) => [
    index('idx_email_registrations_email').on(table.email),
    index('idx_email_registrations_expiry').on(table.expiresAt),
]);

// ACCOUNTS TABLE (OAuth — NextAuth / Better Auth)
// =====================
export const accounts = sqliteTable('accounts', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    userId: text('userId').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    type: text('type').default('oauth').notNull(),
    provider: text('provider').notNull(),
    providerAccountId: text('providerAccountId').notNull(),
    refresh_token: text('refresh_token'),
    access_token: text('access_token'),
    expires_at: integer('expires_at'),
    token_type: text('token_type'),
    scope: text('scope'),
    id_token: text('id_token'),
    session_state: text('session_state'),
    accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
    refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
    password: text('password'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
}, (table) => [
    uniqueIndex('uq_accounts_provider_identity').on(table.provider, table.providerAccountId),
    index('idx_accounts_user_id').on(table.userId),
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
export const authSessions = sqliteTable('auth_sessions', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    token: text('token').notNull().unique(),
    userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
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

export const authVerifications = sqliteTable('auth_verifications', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
}, (table) => [
    index('idx_auth_verifications_identifier').on(table.identifier),
    index('idx_auth_verifications_expires_at').on(table.expiresAt),
]);

// =====================
// COURSES TABLE
// =====================
export const courses = sqliteTable('courses', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    title: text('title').notNull(),
    slug: text('slug').notNull().unique(),
    description: text('description'),
    thumbnailUrl: text('thumbnail_url'),
    price: text('price').notNull().default('0'),
    status: text('status', { enum: ['draft', 'published', 'archived'] }).default('draft').notNull(),
    instructorId: text('instructor_id').references(() => users.id),
    previewVideoUrl: text('preview_video_url'),
    promoPrice: text('promo_price'),
    promoStartsAt: integer('promo_starts_at', { mode: 'timestamp_ms' }),
    promoEndsAt: integer('promo_ends_at', { mode: 'timestamp_ms' }),
    // Structured course content authored in admin (ADR 0005, Phase 2). Each is optional; the page
    // shows a group only when it has content, and never derives these from the rich description.
    summary: text('summary'),
    learningOutcomes: text('learning_outcomes', { mode: 'json' }).$type<string[]>(),
    targetAudience: text('target_audience', { mode: 'json' }).$type<string[]>(),
    prerequisites: text('prerequisites', { mode: 'json' }).$type<string[]>(),
    prerequisiteCourseId: text('prerequisite_course_id')
        .references((): AnySQLiteColumn => courses.id, { onDelete: 'set null' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
}, (table) => [
    index('idx_courses_status').on(table.status),
    index('idx_courses_instructor_id').on(table.instructorId),
    index('idx_courses_prerequisite_course_id').on(table.prerequisiteCourseId),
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
export const courseSections = sqliteTable('course_sections', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    courseId: text('course_id').references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    title: text('title').notNull(),
    orderIndex: integer('order_index').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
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
export const lessons = sqliteTable('lessons', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    courseId: text('course_id').references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    // Deleting a section must never delete its lessons (and with them, learner progress).
    sectionId: text('section_id').references(() => courseSections.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    content: text('content'),
    videoUrl: text('video_url'),
    videoDuration: integer('video_duration').default(0),
    orderIndex: integer('order_index').notNull(),
    isFreePreview: integer('is_free_preview', { mode: 'boolean' }).default(false),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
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
    teachingGuide: one(lessonTeachingGuides, {
        fields: [lessons.id],
        references: [lessonTeachingGuides.lessonId],
    }),
}));

// =====================
// LESSON TEACHING GUIDES TABLE (Instructor-only)
// =====================
// Kept in a separate 1:1 table so public and learner queries on `lessons` never read or
// accidentally expose instructor scripts, cues, or recording markers.
export type LessonProductionStatus = 'outline' | 'scripted' | 'recorded' | 'edited' | 'published';

export type TeachingScriptStep = {
    id: string;
    title: string;
    talkingPoints: string;
    screenCue?: string;
    command?: string;
    codeSnippet?: string;
    codeLanguage?: string;
};

export type RecordingMarker = {
    id: string;
    timeSeconds: number;
    kind: 'retake' | 'cut' | 'highlight' | 'note';
    note?: string;
};

export const lessonTeachingGuides = sqliteTable('lesson_teaching_guides', {
    lessonId: text('lesson_id')
        .primaryKey()
        .references(() => lessons.id, { onDelete: 'cascade' }),
    productionStatus: text('production_status', {
        enum: ['outline', 'scripted', 'recorded', 'edited', 'published'],
    }).default('outline').notNull(),
    targetDurationMinutes: integer('target_duration_minutes'),
    gitBranch: text('git_branch'),
    hook: text('hook'),
    scriptSteps: text('script_steps', { mode: 'json' }).$type<TeachingScriptStep[]>(),
    preRecordChecklist: text('pre_record_checklist', { mode: 'json' }).$type<string[]>(),
    recordingMarkers: text('recording_markers', { mode: 'json' }).$type<RecordingMarker[]>(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
}, (table) => [
    index('idx_lesson_teaching_guides_status').on(table.productionStatus),
]);

export const lessonTeachingGuidesRelations = relations(lessonTeachingGuides, ({ one }) => ({
    lesson: one(lessons, {
        fields: [lessonTeachingGuides.lessonId],
        references: [lessons.id],
    }),
}));

// =====================
// ENROLLMENTS TABLE
// =====================
export const enrollments = sqliteTable('enrollments', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    courseId: text('course_id').references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    enrolledAt: integer('enrolled_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
    progressPercent: integer('progress_percent').default(0),
    completedAt: integer('completed_at', { mode: 'timestamp_ms' }),
    // Set when an admin withdraws access. The row, progress and certificate stay; only an admin clears it.
    revokedAt: integer('revoked_at', { mode: 'timestamp_ms' }),
}, (table) => [
    uniqueIndex('uq_enrollment_user_course').on(table.userId, table.courseId),
    index('idx_enrollments_course_id').on(table.courseId),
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
export const lessonProgress = sqliteTable('lesson_progress', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    lessonId: text('lesson_id').references(() => lessons.id, { onDelete: 'cascade' }).notNull(),
    completed: integer('completed', { mode: 'boolean' }).default(false),
    watchTimeSeconds: integer('watch_time_seconds').default(0),
    lastWatchedAt: integer('last_watched_at', { mode: 'timestamp_ms' }),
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
export const payments = sqliteTable('payments', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    courseId: text('course_id').references(() => courses.id, { onDelete: 'set null' }),
    bundleId: text('bundle_id').references(() => bundles.id, { onDelete: 'set null' }),
    amount: text('amount').notNull(),
    currency: text('currency').default('THB').notNull(),
    method: text('method', { enum: ['stripe', 'promptpay', 'bank_transfer'] }).notNull(),
    stripePaymentId: text('stripe_payment_id'),
    slipUrl: text('slip_url'),
    promptpayTransRef: text('promptpay_trans_ref'),
    itemTitle: text('item_title'),
    status: text('status', { enum: ['pending', 'completed', 'failed', 'refunded', 'verifying'] }).default('pending').notNull(),
    retryCount: integer('retry_count').default(0),
    lastRetryAt: integer('last_retry_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
}, (table) => [
    index('idx_payments_user_id').on(table.userId),
    index('idx_payments_course_id').on(table.courseId),
    index('idx_payments_bundle_id').on(table.bundleId),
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
export const paymentCourseGrants = sqliteTable('payment_course_grants', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    paymentId: text('payment_id').references(() => payments.id, { onDelete: 'cascade' }).notNull(),
    courseId: text('course_id').references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
}, (table) => [
    uniqueIndex('uq_payment_course_grants_payment_course').on(table.paymentId, table.courseId),
    index('idx_payment_course_grants_course_id').on(table.courseId),
]);

// =====================
// AUTH RATE LIMIT BUCKETS
// =====================
export const rateLimitBuckets = sqliteTable('rate_limit_buckets', {
    keyHash: text('key_hash').primaryKey(),
    count: integer('count').notNull(),
    resetAt: integer('reset_at', { mode: 'timestamp_ms' }).notNull(),
}, (table) => [
    index('idx_rate_limit_buckets_reset_at').on(table.resetAt),
]);

// =====================
// REVOKED SESSIONS TABLE
// =====================
export const revokedSessions = sqliteTable('revoked_sessions', {
    sessionId: text('session_id').primaryKey(),
    userId: text('user_id').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    revokedAt: integer('revoked_at', { mode: 'timestamp_ms' }).notNull(),
}, (table) => [
    index('idx_revoked_sessions_expires_at').on(table.expiresAt),
    index('idx_revoked_sessions_user_id').on(table.userId),
]);

// =====================
// STRIPE EVENTS TABLE
// =====================
export const stripeEvents = sqliteTable('stripe_events', {
    id: text('id').primaryKey(),
    type: text('type').notNull(),
    paymentId: text('payment_id').references(() => payments.id, { onDelete: 'set null' }),
    processedAt: integer('processed_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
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
export const auditLogs = sqliteTable('audit_logs', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    oldValue: text('old_value'),
    newValue: text('new_value'),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
}, (table) => [
    index('idx_audit_logs_created_at').on(table.createdAt),
    index('idx_audit_logs_action').on(table.action),
    index('idx_audit_logs_entity').on(table.entityType, table.entityId),
    index('idx_audit_logs_user_id').on(table.userId),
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
export const tags = sqliteTable('tags', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    name: text('name').notNull().unique(),
    slug: text('slug').notNull().unique(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
});

export const courseTags = sqliteTable('course_tags', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    courseId: text('course_id').references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    tagId: text('tag_id').references(() => tags.id, { onDelete: 'cascade' }).notNull(),
}, (table) => [
    index('idx_course_tags_course_tag').on(table.courseId, table.tagId),
    index('idx_course_tags_tag_id').on(table.tagId),
]);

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
export const reviews = sqliteTable('reviews', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    courseId: text('course_id').references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    rating: integer('rating').notNull(),
    comment: text('comment'),
    displayName: text('display_name'),
    isVerified: integer('is_verified', { mode: 'boolean' }).default(false),
    isHidden: integer('is_hidden', { mode: 'boolean' }).default(false),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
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
export const bundles = sqliteTable('bundles', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    title: text('title').notNull(),
    slug: text('slug').notNull().unique(),
    description: text('description'),
    thumbnailUrl: text('thumbnail_url'),
    price: text('price').notNull(),
    status: text('status', { enum: ['draft', 'published', 'archived'] }).default('draft').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
}, (table) => [
    index('idx_bundles_status').on(table.status),
]);

export const bundleCourses = sqliteTable('bundle_courses', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    bundleId: text('bundle_id').references(() => bundles.id, { onDelete: 'cascade' }).notNull(),
    courseId: text('course_id').references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    orderIndex: integer('order_index').default(0),
}, (table) => [
    index('idx_bundle_courses_bundle_id').on(table.bundleId),
    index('idx_bundle_courses_course_id').on(table.courseId),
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
export const certificates = sqliteTable('certificates', {
    id: text('id').primaryKey().$defaultFn(() => createId()),
    userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    courseId: text('course_id').references(() => courses.id, { onDelete: 'cascade' }).notNull(),
    certificateCode: text('certificate_code').notNull().unique(),
    recipientName: text('recipient_name').notNull(),
    courseTitle: text('course_title').notNull(),
    completedAt: integer('completed_at', { mode: 'timestamp_ms' }).notNull(),
    issuedAt: integer('issued_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()),
    revokedAt: integer('revoked_at', { mode: 'timestamp_ms' }),
    revokedReason: text('revoked_reason'),
}, (table) => [
    index('idx_certificates_user_id').on(table.userId),
    index('idx_certificates_course_id').on(table.courseId),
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
export type NewLesson = typeof lessons.$inferInsert;
export type LessonTeachingGuide = typeof lessonTeachingGuides.$inferSelect;
export type NewLessonTeachingGuide = typeof lessonTeachingGuides.$inferInsert;
export type NewCourseSection = typeof courseSections.$inferInsert;
export type Payment = typeof payments.$inferSelect;
export type NewReview = typeof reviews.$inferInsert;
export type Certificate = typeof certificates.$inferSelect;
export type NewBundle = typeof bundles.$inferInsert;
export type NewBundleCourse = typeof bundleCourses.$inferInsert;
export type RateLimitBucket = typeof rateLimitBuckets.$inferSelect;
export type RevokedSession = typeof revokedSessions.$inferSelect;
export type NewRevokedSession = typeof revokedSessions.$inferInsert;
export type AuthSession = typeof authSessions.$inferSelect;
export type NewAuthSession = typeof authSessions.$inferInsert;
export type AuthVerification = typeof authVerifications.$inferSelect;
export type NewAuthVerification = typeof authVerifications.$inferInsert;
