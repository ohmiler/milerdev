CREATE INDEX `idx_accounts_user_id` ON `accounts` (`userId`);--> statement-breakpoint
CREATE INDEX `idx_audit_logs_user_id` ON `audit_logs` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_bundle_courses_course_id` ON `bundle_courses` (`course_id`);--> statement-breakpoint
CREATE INDEX `idx_bundles_status` ON `bundles` (`status`);--> statement-breakpoint
CREATE INDEX `idx_certificates_course_id` ON `certificates` (`course_id`);--> statement-breakpoint
CREATE INDEX `idx_course_tags_course_tag` ON `course_tags` (`course_id`,`tag_id`);--> statement-breakpoint
CREATE INDEX `idx_course_tags_tag_id` ON `course_tags` (`tag_id`);--> statement-breakpoint
CREATE INDEX `idx_courses_instructor_id` ON `courses` (`instructor_id`);--> statement-breakpoint
CREATE INDEX `idx_courses_prerequisite_course_id` ON `courses` (`prerequisite_course_id`);--> statement-breakpoint
CREATE INDEX `idx_enrollments_course_id` ON `enrollments` (`course_id`);--> statement-breakpoint
CREATE INDEX `idx_payments_course_id` ON `payments` (`course_id`);--> statement-breakpoint
CREATE INDEX `idx_payments_bundle_id` ON `payments` (`bundle_id`);