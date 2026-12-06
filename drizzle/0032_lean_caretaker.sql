DROP INDEX `idx_certificates_user_id` ON `certificates`;--> statement-breakpoint
DROP INDEX `idx_lesson_progress_user_id` ON `lesson_progress`;--> statement-breakpoint
CREATE INDEX `idx_certificates_issued_at` ON `certificates` (`issued_at`);--> statement-breakpoint
CREATE INDEX `idx_lessons_course_order` ON `lessons` (`course_id`,`order_index`);--> statement-breakpoint
CREATE INDEX `idx_payments_user_created_at` ON `payments` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_payments_user_status` ON `payments` (`user_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_payments_method_status_created_at` ON `payments` (`method`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_payments_status_created_at` ON `payments` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_users_role_deactivated_at` ON `users` (`role`,`deactivated_at`);