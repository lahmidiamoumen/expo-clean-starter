ALTER TABLE `outbox` ADD `evidence_attempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `outbox` ADD `evidence_retry_at` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE `sync_metadata` SET `evidence_expires_at` = NULL;
