CREATE TABLE `run_product_outcomes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`run_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`finished_at` integer NOT NULL,
	`searches_used` integer NOT NULL,
	`offers_seen` integer NOT NULL,
	`offers_rejected` integer NOT NULL,
	`offers_decided` integer NOT NULL,
	`duplicates_skipped` integer NOT NULL,
	`price_points_written` integer NOT NULL,
	`review_items_created` integer NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `run_product_outcomes_run_idx` ON `run_product_outcomes` (`run_id`);--> statement-breakpoint
CREATE INDEX `run_product_outcomes_product_idx` ON `run_product_outcomes` (`product_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `run_product_outcomes_unique` ON `run_product_outcomes` (`run_id`,`product_id`);--> statement-breakpoint
CREATE TABLE `run_product_rejections` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`run_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`reason_rule` text NOT NULL,
	`reason_detail` text NOT NULL,
	`count` integer NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `run_product_rejections_run_idx` ON `run_product_rejections` (`run_id`);--> statement-breakpoint
CREATE INDEX `run_product_rejections_product_idx` ON `run_product_rejections` (`product_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `run_product_rejections_unique` ON `run_product_rejections` (`run_id`,`product_id`,`reason_rule`,`reason_detail`);