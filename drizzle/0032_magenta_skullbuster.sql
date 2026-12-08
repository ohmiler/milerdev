CREATE TABLE `auth_sessions` (
	`id` varchar(36) NOT NULL,
	`token` varchar(255) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`expires_at` datetime NOT NULL,
	`ip_address` varchar(45),
	`user_agent` text,
	`created_at` datetime NOT NULL,
	`updated_at` datetime NOT NULL,
	CONSTRAINT `auth_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `auth_sessions_token_unique` UNIQUE(`token`)
);
--> statement-breakpoint
CREATE TABLE `auth_verifications` (
	`id` varchar(36) NOT NULL,
	`identifier` varchar(255) NOT NULL,
	`value` text NOT NULL,
	`expires_at` datetime NOT NULL,
	`created_at` datetime,
	`updated_at` datetime,
	CONSTRAINT `auth_verifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `accounts` MODIFY COLUMN `type` varchar(255) NOT NULL DEFAULT 'oauth';--> statement-breakpoint
ALTER TABLE `accounts` ADD `access_token_expires_at` datetime;--> statement-breakpoint
ALTER TABLE `accounts` ADD `refresh_token_expires_at` datetime;--> statement-breakpoint
ALTER TABLE `accounts` ADD `password` varchar(255);--> statement-breakpoint
ALTER TABLE `accounts` ADD `created_at` datetime;--> statement-breakpoint
ALTER TABLE `accounts` ADD `updated_at` datetime;--> statement-breakpoint
ALTER TABLE `users` ADD `email_verified` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `auth_sessions` ADD CONSTRAINT `auth_sessions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_auth_sessions_user_id` ON `auth_sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_auth_sessions_expires_at` ON `auth_sessions` (`expires_at`);--> statement-breakpoint
CREATE INDEX `idx_auth_verifications_identifier` ON `auth_verifications` (`identifier`);--> statement-breakpoint
CREATE INDEX `idx_auth_verifications_expires_at` ON `auth_verifications` (`expires_at`);--> statement-breakpoint
UPDATE `users` SET `email_verified` = true WHERE `email_verified_at` IS NOT NULL;