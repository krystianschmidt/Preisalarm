CREATE TABLE `assistant_usage` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` integer NOT NULL,
	`purpose` text NOT NULL,
	`model` text NOT NULL,
	`input_tokens` integer NOT NULL,
	`output_tokens` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `assistant_usage_at_idx` ON `assistant_usage` (`at`);--> statement-breakpoint
CREATE TABLE `models` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`excluded` integer DEFAULT false NOT NULL,
	`details_json` text,
	`fetched_at` integer,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `models_product_key_unique` ON `models` (`product_id`,`key`);--> statement-breakpoint
CREATE TABLE `offers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`key` text NOT NULL,
	`offer_json` text NOT NULL,
	`first_seen` integer NOT NULL,
	`last_seen` integer NOT NULL,
	`is_current` integer DEFAULT true NOT NULL,
	`reading_json` text,
	`read_for` text,
	`model_key` text,
	`verdict` text NOT NULL,
	`rule` text,
	`reason` text,
	`bundle_count` integer,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `offers_product_key_unique` ON `offers` (`product_id`,`key`);--> statement-breakpoint
ALTER TABLE `jobs` ADD `model_key` text;--> statement-breakpoint
ALTER TABLE `matches` ADD `settled_json` text;--> statement-breakpoint
ALTER TABLE `price_points` ADD `shipping` integer;--> statement-breakpoint
ALTER TABLE `price_points` ADD `second_hand` integer;--> statement-breakpoint
-- Whether an offer counts now follows from what is known about it.
UPDATE `price_points` SET `disregarded_reason` = 'ruled-out' WHERE `disregarded_reason` = 'offer-excluded';--> statement-breakpoint
-- `matches` keeps what the user said, not what the filter made of an offer. A
-- yes is theirs if it answered a question.
DELETE FROM `matches` WHERE `decision` = 'accepted' AND NOT EXISTS (
	SELECT 1 FROM `review_items`
	WHERE `review_items`.`product_id` = `matches`.`product_id`
		AND `review_items`.`decision` = 'confirmed'
		AND instr(
			`review_items`.`candidate_json`,
			CASE WHEN `matches`.`url` LIKE 'google:%' THEN substr(`matches`.`url`, 8) ELSE `matches`.`url` END
		) > 0
);
