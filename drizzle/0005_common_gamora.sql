PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_review_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`candidate_json` text NOT NULL,
	`question` text NOT NULL,
	`reason_rule` text,
	`reason_detail` text,
	`status` text DEFAULT 'open' NOT NULL,
	`decision` text,
	`decided_at` integer,
	`learned_token` text,
	`price_point_id` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`price_point_id`) REFERENCES `price_points`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_review_items`("id", "product_id", "candidate_json", "question", "reason_rule", "reason_detail", "status", "decision", "decided_at", "learned_token", "price_point_id", "created_at") SELECT "id", "product_id", "candidate_json", "question", "reason_rule", "reason_detail", "status", "decision", "decided_at", "learned_token", "price_point_id", "created_at" FROM `review_items`;--> statement-breakpoint
DROP TABLE `review_items`;--> statement-breakpoint
ALTER TABLE `__new_review_items` RENAME TO `review_items`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `review_items_status_idx` ON `review_items` (`status`);