CREATE INDEX `idx_audit_logs_created_at` ON `audit_logs` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_audit_logs_action` ON `audit_logs` (`action`);--> statement-breakpoint
CREATE INDEX `idx_audit_logs_entity` ON `audit_logs` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `idx_courses_status` ON `courses` (`status`);--> statement-breakpoint
CREATE INDEX `idx_enrollments_enrolled_at` ON `enrollments` (`enrolled_at`);--> statement-breakpoint
CREATE INDEX `idx_users_reset_token` ON `users` (`reset_token`);--> statement-breakpoint
CREATE INDEX `idx_users_created_at` ON `users` (`created_at`);