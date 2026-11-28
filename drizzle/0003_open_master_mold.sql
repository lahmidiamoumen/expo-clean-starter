ALTER TABLE `sync_metadata` ADD `enqueue_sequence` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `sync_metadata` SET `enqueue_sequence` = (SELECT coalesce(max(sequence), 0) FROM outbox WHERE outbox.tenant_id = sync_metadata.tenant_id);
