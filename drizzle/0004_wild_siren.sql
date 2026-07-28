ALTER TABLE `review_items` ADD `learned_token` text;--> statement-breakpoint
ALTER TABLE `review_items` ADD `price_point_id` integer REFERENCES price_points(id);