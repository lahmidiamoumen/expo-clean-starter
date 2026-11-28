PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_outbox` (
	`tenant_id` text NOT NULL,
	`operation_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`payload` text NOT NULL,
	`state` text NOT NULL,
	`reason` text,
	`evidence_id` text,
	`kind` text NOT NULL,
	`sequence` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`tenant_id`, `operation_id`)
);
--> statement-breakpoint
INSERT INTO `__new_outbox`("tenant_id", "operation_id", "actor_id", "payload", "state", "reason", "evidence_id", "kind", "sequence") SELECT "tenant_id", "operation_id", "actor_id", "payload", "state", "reason", "evidence_id", "kind", "sequence" FROM `outbox`;--> statement-breakpoint
DROP TABLE `outbox`;--> statement-breakpoint
ALTER TABLE `__new_outbox` RENAME TO `outbox`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `outbox_drain` ON `outbox` (`tenant_id`,`kind`,`state`,`sequence`);--> statement-breakpoint
CREATE TABLE `__new_sync_metadata` (
	`tenant_id` text NOT NULL,
	`feature_id` text NOT NULL,
	`cursor` integer DEFAULT 0 NOT NULL,
	`verified_at` integer NOT NULL,
	`status` text DEFAULT 'offline' NOT NULL,
	`blocked` integer DEFAULT false NOT NULL,
	`last_seen_at` integer DEFAULT 0 NOT NULL,
	`clock_blocked` integer DEFAULT false NOT NULL,
	`enqueue_sequence` integer DEFAULT 0 NOT NULL,
	`revoked_at` integer,
	`evidence_expires_at` integer,
	PRIMARY KEY(`tenant_id`, `feature_id`)
);
--> statement-breakpoint
INSERT INTO `__new_sync_metadata`("tenant_id", "feature_id", "cursor", "verified_at", "status", "blocked", "last_seen_at", "clock_blocked", "enqueue_sequence", "revoked_at", "evidence_expires_at") SELECT "tenant_id", "feature_id", "cursor", "verified_at", "status", "blocked", "last_seen_at", "clock_blocked", "enqueue_sequence", "revoked_at", "evidence_expires_at" FROM `sync_metadata`;--> statement-breakpoint
DROP TABLE `sync_metadata`;--> statement-breakpoint
ALTER TABLE `__new_sync_metadata` RENAME TO `sync_metadata`;