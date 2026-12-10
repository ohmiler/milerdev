CREATE TABLE `lesson_teaching_guides` (
	`lesson_id` text PRIMARY KEY NOT NULL,
	`production_status` text DEFAULT 'outline' NOT NULL,
	`target_duration_minutes` integer,
	`git_branch` text,
	`hook` text,
	`script_steps` text,
	`pre_record_checklist` text,
	`recording_markers` text,
	`created_at` integer,
	`updated_at` integer,
	FOREIGN KEY (`lesson_id`) REFERENCES `lessons`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_lesson_teaching_guides_status` ON `lesson_teaching_guides` (`production_status`);