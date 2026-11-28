ALTER TABLE `outbox` ADD `kind` text DEFAULT 'stock.adjustment.v1' NOT NULL;--> statement-breakpoint
ALTER TABLE `outbox` ADD `sequence` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `outbox` SET `sequence` = rowid;--> statement-breakpoint
CREATE INDEX `outbox_drain` ON `outbox` (`tenant_id`,`kind`,`state`,`sequence`);--> statement-breakpoint
ALTER TABLE `sync_metadata` ADD `last_seen_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `sync_metadata` ADD `clock_blocked` integer DEFAULT false NOT NULL;
