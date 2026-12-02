DROP INDEX `idx_payments_coupon_id` ON `payments`;--> statement-breakpoint
ALTER TABLE `certificates` DROP COLUMN `certificate_theme`;--> statement-breakpoint
ALTER TABLE `certificates` DROP COLUMN `certificate_header_image`;--> statement-breakpoint
ALTER TABLE `courses` DROP COLUMN `certificate_color`;--> statement-breakpoint
ALTER TABLE `courses` DROP COLUMN `certificate_header_image`;--> statement-breakpoint
ALTER TABLE `courses` DROP COLUMN `certificate_badge`;--> statement-breakpoint
ALTER TABLE `payments` DROP COLUMN `coupon_id`;--> statement-breakpoint
ALTER TABLE `payments` DROP COLUMN `attributed_exposure_id`;