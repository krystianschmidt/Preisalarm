CREATE TABLE `run_failures` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`run_id` integer NOT NULL,
	`product_id` integer,
	`product_title` text NOT NULL,
	`query` text,
	`message` text NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `run_failures_run_idx` ON `run_failures` (`run_id`);--> statement-breakpoint
CREATE INDEX `run_failures_product_idx` ON `run_failures` (`product_id`);--> statement-breakpoint
CREATE TABLE `runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`outcome` text,
	`searches_used` integer,
	`offers_seen` integer,
	`price_points_created` integer,
	`matches_recorded` integer,
	`review_items_created` integer,
	`duplicates_skipped` integer,
	`alerts_sent` integer,
	`budget_exhausted` integer,
	`unprocessed_count` integer
);
--> statement-breakpoint
CREATE INDEX `runs_started_idx` ON `runs` (`started_at`);