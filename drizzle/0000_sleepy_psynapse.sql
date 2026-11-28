CREATE TABLE `stock_balances` (
	`tenant_id` text NOT NULL,
	`item_id` text NOT NULL,
	`confirmed` integer DEFAULT 0 NOT NULL,
	`pending` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`tenant_id`, `item_id`)
);
--> statement-breakpoint
CREATE TABLE `stock_items` (
	`tenant_id` text NOT NULL,
	`item_id` text NOT NULL,
	`name` text NOT NULL,
	`active` integer NOT NULL,
	PRIMARY KEY(`tenant_id`, `item_id`)
);
--> statement-breakpoint
CREATE TABLE `stock_movements` (
	`tenant_id` text NOT NULL,
	`operation_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`item_id` text NOT NULL,
	`delta` integer NOT NULL,
	`recorded_at` integer NOT NULL,
	`server_seq` integer,
	`state` text NOT NULL,
	PRIMARY KEY(`tenant_id`, `operation_id`)
);
--> statement-breakpoint
CREATE TABLE `outbox` (
	`tenant_id` text NOT NULL,
	`operation_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`payload` text NOT NULL,
	`state` text NOT NULL,
	`reason` text,
	PRIMARY KEY(`tenant_id`, `operation_id`)
);
--> statement-breakpoint
CREATE TABLE `sync_metadata` (
	`tenant_id` text PRIMARY KEY NOT NULL,
	`cursor` integer DEFAULT 0 NOT NULL,
	`verified_at` integer NOT NULL,
	`status` text DEFAULT 'offline' NOT NULL
);
