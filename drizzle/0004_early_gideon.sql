PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_sync_metadata` (
	`tenant_id` text NOT NULL,
	`feature_id` text DEFAULT 'inventory-example' NOT NULL,
	`cursor` integer DEFAULT 0 NOT NULL,
	`verified_at` integer NOT NULL,
	`status` text DEFAULT 'offline' NOT NULL,
	`blocked` integer DEFAULT false NOT NULL,
	`last_seen_at` integer DEFAULT 0 NOT NULL,
	`clock_blocked` integer DEFAULT false NOT NULL,
	`enqueue_sequence` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`tenant_id`, `feature_id`)
);
--> statement-breakpoint
INSERT INTO `__new_sync_metadata`("tenant_id", "feature_id", "cursor", "verified_at", "status", "blocked", "last_seen_at", "clock_blocked", "enqueue_sequence") SELECT "tenant_id", 'inventory-example', "cursor", "verified_at", "status", "blocked", "last_seen_at", "clock_blocked", "enqueue_sequence" FROM `sync_metadata`;--> statement-breakpoint
DROP TABLE `sync_metadata`;--> statement-breakpoint
ALTER TABLE `__new_sync_metadata` RENAME TO `sync_metadata`;--> statement-breakpoint
PRAGMA foreign_keys=ON;
