CREATE TABLE `jobs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`product_id` integer,
	`requested_at` integer NOT NULL,
	`started_at` integer,
	`finished_at` integer,
	`outcome` text,
	`message` text,
	`run_id` integer,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `jobs_outcome_idx` ON `jobs` (`outcome`);--> statement-breakpoint
CREATE INDEX `jobs_product_idx` ON `jobs` (`product_id`);--> statement-breakpoint
CREATE TABLE `provider_quota` (
	`singleton` integer PRIMARY KEY NOT NULL,
	`searches_left` integer NOT NULL,
	`searches_per_month` integer NOT NULL,
	`renews_on` text,
	`checked_at` integer NOT NULL,
	CONSTRAINT "provider_quota_singleton_check" CHECK("provider_quota"."singleton" = 1)
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `worker_status` (
	`singleton` integer PRIMARY KEY NOT NULL,
	`started_at` integer NOT NULL,
	`seen_at` integer NOT NULL,
	`stopped_at` integer,
	`next_run_at` integer,
	`activity_json` text,
	CONSTRAINT "worker_status_singleton_check" CHECK("worker_status"."singleton" = 1)
);
--> statement-breakpoint
ALTER TABLE `products` ADD `search_interval` text DEFAULT 'every-run' NOT NULL;--> statement-breakpoint
ALTER TABLE `runs` ADD `trigger` text DEFAULT 'schedule' NOT NULL;