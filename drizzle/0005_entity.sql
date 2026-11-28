ALTER TABLE `outbox` ADD `evidence_id` text;
--> statement-breakpoint
ALTER TABLE `sync_metadata` ADD `revoked_at` integer;
--> statement-breakpoint
ALTER TABLE `sync_metadata` ADD `evidence_expires_at` integer;
