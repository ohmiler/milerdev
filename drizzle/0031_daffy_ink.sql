CREATE TABLE `revoked_sessions` (
	`session_id` varchar(64) NOT NULL,
	`user_id` varchar(128) NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	`revoked_at` datetime(3) NOT NULL,
	CONSTRAINT `revoked_sessions_session_id` PRIMARY KEY(`session_id`)
);
--> statement-breakpoint
ALTER TABLE `certificates` ADD CONSTRAINT `uq_certificates_user_course` UNIQUE(`user_id`,`course_id`);--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `uq_payments_stripe_payment_id` UNIQUE(`stripe_payment_id`);--> statement-breakpoint
ALTER TABLE `reviews` ADD CONSTRAINT `uq_reviews_user_course` UNIQUE(`user_id`,`course_id`);--> statement-breakpoint
CREATE INDEX `idx_revoked_sessions_expires_at` ON `revoked_sessions` (`expires_at`);--> statement-breakpoint
CREATE INDEX `idx_revoked_sessions_user_id` ON `revoked_sessions` (`user_id`);