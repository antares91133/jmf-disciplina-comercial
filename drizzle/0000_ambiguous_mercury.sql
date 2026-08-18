CREATE TABLE `activities` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text NOT NULL,
	`type` text NOT NULL,
	`contact` text NOT NULL,
	`result` text NOT NULL,
	`duration` integer NOT NULL,
	`next_action` text NOT NULL,
	`due_date` text NOT NULL,
	`notion_page_id` text,
	`sync_status` text DEFAULT 'awaiting_credentials' NOT NULL,
	`sync_error` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_activities_user_created` ON `activities` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_activities_sync_status` ON `activities` (`sync_status`);