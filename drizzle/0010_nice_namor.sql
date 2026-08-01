CREATE TABLE `worker_ownership` (
	`singleton` integer PRIMARY KEY NOT NULL,
	`pid` integer NOT NULL,
	`owner_token` text NOT NULL,
	`acquired_at` integer NOT NULL,
	CONSTRAINT "worker_ownership_singleton_check" CHECK("worker_ownership"."singleton" = 1)
);
