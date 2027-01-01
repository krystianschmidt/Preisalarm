PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_alerts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`price_point_id` integer,
	`sent_at` integer NOT NULL,
	`channel` text NOT NULL,
	`kind` text DEFAULT 'target' NOT NULL,
	`message` text,
	`held_until` integer,
	`threshold_amount` integer,
	`threshold_scope` text,
	`comparison_value` integer,
	`quantity` integer,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`price_point_id`) REFERENCES `price_points`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- Written by hand: the generated statement also read the three new columns out
-- of the old table, which does not have them.
INSERT INTO `__new_alerts`(`id`, `product_id`, `price_point_id`, `sent_at`, `channel`, `threshold_amount`, `threshold_scope`, `comparison_value`, `quantity`) SELECT `id`, `product_id`, `price_point_id`, `sent_at`, `channel`, `threshold_amount`, `threshold_scope`, `comparison_value`, `quantity` FROM `alerts`;--> statement-breakpoint
DROP TABLE `alerts`;--> statement-breakpoint
ALTER TABLE `__new_alerts` RENAME TO `alerts`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `alerts_product_idx` ON `alerts` (`product_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `alerts_price_point_unique` ON `alerts` (`price_point_id`);--> statement-breakpoint
ALTER TABLE `offers` ADD `untold` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `alert_mode` text DEFAULT 'once' NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `alert_on_low` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `products` ADD `alert_on_fall` integer;--> statement-breakpoint
ALTER TABLE `products` ADD `bought_at` integer;--> statement-breakpoint
ALTER TABLE `products` ADD `bought_price` integer;--> statement-breakpoint
ALTER TABLE `products` ADD `bought_from` text;--> statement-breakpoint
ALTER TABLE `worker_status` ADD `problem_json` text;