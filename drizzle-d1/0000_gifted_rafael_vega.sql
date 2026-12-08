CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`type` text DEFAULT 'oauth' NOT NULL,
	`provider` text NOT NULL,
	`providerAccountId` text NOT NULL,
	`refresh_token` text,
	`access_token` text,
	`expires_at` integer,
	`token_type` text,
	`scope` text,
	`id_token` text,
	`session_state` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`password` text,
	`created_at` integer,
	`updated_at` integer,
	FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_accounts_provider_identity` ON `accounts` (`provider`,`providerAccountId`);--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text,
	`old_value` text,
	`new_value` text,
	`ip_address` text,
	`user_agent` text,
	`created_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_audit_logs_created_at` ON `audit_logs` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_audit_logs_action` ON `audit_logs` (`action`);--> statement-breakpoint
CREATE INDEX `idx_audit_logs_entity` ON `audit_logs` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE TABLE `auth_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `auth_sessions_token_unique` ON `auth_sessions` (`token`);--> statement-breakpoint
CREATE INDEX `idx_auth_sessions_user_id` ON `auth_sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_auth_sessions_expires_at` ON `auth_sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `auth_verifications` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer,
	`updated_at` integer
);
--> statement-breakpoint
CREATE INDEX `idx_auth_verifications_identifier` ON `auth_verifications` (`identifier`);--> statement-breakpoint
CREATE INDEX `idx_auth_verifications_expires_at` ON `auth_verifications` (`expires_at`);--> statement-breakpoint
CREATE TABLE `bundle_courses` (
	`id` text PRIMARY KEY NOT NULL,
	`bundle_id` text NOT NULL,
	`course_id` text NOT NULL,
	`order_index` integer DEFAULT 0,
	FOREIGN KEY (`bundle_id`) REFERENCES `bundles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_bundle_courses_bundle_id` ON `bundle_courses` (`bundle_id`);--> statement-breakpoint
CREATE TABLE `bundles` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`slug` text NOT NULL,
	`description` text,
	`thumbnail_url` text,
	`price` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_at` integer,
	`updated_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bundles_slug_unique` ON `bundles` (`slug`);--> statement-breakpoint
CREATE TABLE `certificates` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`course_id` text NOT NULL,
	`certificate_code` text NOT NULL,
	`recipient_name` text NOT NULL,
	`course_title` text NOT NULL,
	`completed_at` integer NOT NULL,
	`issued_at` integer,
	`revoked_at` integer,
	`revoked_reason` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `certificates_certificate_code_unique` ON `certificates` (`certificate_code`);--> statement-breakpoint
CREATE INDEX `idx_certificates_user_id` ON `certificates` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_certificates_user_course` ON `certificates` (`user_id`,`course_id`);--> statement-breakpoint
CREATE TABLE `course_sections` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`title` text NOT NULL,
	`order_index` integer NOT NULL,
	`created_at` integer,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_course_sections_course_id` ON `course_sections` (`course_id`);--> statement-breakpoint
CREATE TABLE `course_tags` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`tag_id` text NOT NULL,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `courses` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`slug` text NOT NULL,
	`description` text,
	`thumbnail_url` text,
	`price` text DEFAULT '0' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`instructor_id` text,
	`preview_video_url` text,
	`promo_price` text,
	`promo_starts_at` integer,
	`promo_ends_at` integer,
	`summary` text,
	`learning_outcomes` text,
	`target_audience` text,
	`prerequisites` text,
	`prerequisite_course_id` text,
	`created_at` integer,
	`updated_at` integer,
	FOREIGN KEY (`instructor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`prerequisite_course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `courses_slug_unique` ON `courses` (`slug`);--> statement-breakpoint
CREATE INDEX `idx_courses_status` ON `courses` (`status`);--> statement-breakpoint
CREATE TABLE `email_registrations` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`return_to` text NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_email_registrations_email` ON `email_registrations` (`email`);--> statement-breakpoint
CREATE INDEX `idx_email_registrations_expiry` ON `email_registrations` (`expires_at`);--> statement-breakpoint
CREATE TABLE `enrollments` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`course_id` text NOT NULL,
	`enrolled_at` integer,
	`progress_percent` integer DEFAULT 0,
	`completed_at` integer,
	`revoked_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_enrollment_user_course` ON `enrollments` (`user_id`,`course_id`);--> statement-breakpoint
CREATE INDEX `idx_enrollments_enrolled_at` ON `enrollments` (`enrolled_at`);--> statement-breakpoint
CREATE TABLE `lesson_progress` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`lesson_id` text NOT NULL,
	`completed` integer DEFAULT false,
	`watch_time_seconds` integer DEFAULT 0,
	`last_watched_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_lesson_progress_user_lesson` ON `lesson_progress` (`user_id`,`lesson_id`);--> statement-breakpoint
CREATE INDEX `idx_lesson_progress_user_id` ON `lesson_progress` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_lesson_progress_lesson_id` ON `lesson_progress` (`lesson_id`);--> statement-breakpoint
CREATE TABLE `lessons` (
	`id` text PRIMARY KEY NOT NULL,
	`course_id` text NOT NULL,
	`section_id` text,
	`title` text NOT NULL,
	`content` text,
	`video_url` text,
	`video_duration` integer DEFAULT 0,
	`order_index` integer NOT NULL,
	`is_free_preview` integer DEFAULT false,
	`created_at` integer,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`section_id`) REFERENCES `course_sections`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_lessons_course_id` ON `lessons` (`course_id`);--> statement-breakpoint
CREATE INDEX `idx_lessons_section_id` ON `lessons` (`section_id`);--> statement-breakpoint
CREATE TABLE `payment_course_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`payment_id` text NOT NULL,
	`course_id` text NOT NULL,
	`created_at` integer,
	FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_payment_course_grants_payment_course` ON `payment_course_grants` (`payment_id`,`course_id`);--> statement-breakpoint
CREATE INDEX `idx_payment_course_grants_course_id` ON `payment_course_grants` (`course_id`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`course_id` text,
	`bundle_id` text,
	`amount` text NOT NULL,
	`currency` text DEFAULT 'THB' NOT NULL,
	`method` text NOT NULL,
	`stripe_payment_id` text,
	`slip_url` text,
	`promptpay_trans_ref` text,
	`item_title` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`retry_count` integer DEFAULT 0,
	`last_retry_at` integer,
	`created_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`bundle_id`) REFERENCES `bundles`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_payments_user_id` ON `payments` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_payments_created_at` ON `payments` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_payments_status` ON `payments` (`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_payments_promptpay_trans_ref` ON `payments` (`promptpay_trans_ref`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_payments_stripe_payment_id` ON `payments` (`stripe_payment_id`);--> statement-breakpoint
CREATE TABLE `rate_limit_buckets` (
	`key_hash` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`reset_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_rate_limit_buckets_reset_at` ON `rate_limit_buckets` (`reset_at`);--> statement-breakpoint
CREATE TABLE `reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`course_id` text NOT NULL,
	`rating` integer NOT NULL,
	`comment` text,
	`display_name` text,
	`is_verified` integer DEFAULT false,
	`is_hidden` integer DEFAULT false,
	`created_at` integer,
	`updated_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_reviews_course_hidden` ON `reviews` (`course_id`,`is_hidden`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_reviews_user_course` ON `reviews` (`user_id`,`course_id`);--> statement-breakpoint
CREATE TABLE `revoked_sessions` (
	`session_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_revoked_sessions_expires_at` ON `revoked_sessions` (`expires_at`);--> statement-breakpoint
CREATE INDEX `idx_revoked_sessions_user_id` ON `revoked_sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `stripe_events` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`payment_id` text,
	`processed_at` integer,
	`created_at` integer,
	FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_stripe_events_payment_id` ON `stripe_events` (`payment_id`);--> statement-breakpoint
CREATE INDEX `idx_stripe_events_type` ON `stripe_events` (`type`);--> statement-breakpoint
CREATE TABLE `tags` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`created_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tags_name_unique` ON `tags` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `tags_slug_unique` ON `tags` (`slug`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`password_hash` text,
	`name` text,
	`avatar_url` text,
	`role` text DEFAULT 'student' NOT NULL,
	`headline` text,
	`bio` text,
	`profile_links` text,
	`session_version` integer DEFAULT 0 NOT NULL,
	`deactivated_at` integer,
	`email_verified` integer DEFAULT false NOT NULL,
	`email_verified_at` integer,
	`reset_token` text,
	`reset_expires` integer,
	`created_at` integer,
	`updated_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE INDEX `idx_users_deactivated_at` ON `users` (`deactivated_at`);--> statement-breakpoint
CREATE INDEX `idx_users_reset_token` ON `users` (`reset_token`);--> statement-breakpoint
CREATE INDEX `idx_users_created_at` ON `users` (`created_at`);