// Generated from Drizzle journal and SQL.
export const localMigrations = [
  {
    "id": "0000_sleepy_psynapse",
    "sql": "CREATE TABLE `stock_balances` (\n\t`tenant_id` text NOT NULL,\n\t`item_id` text NOT NULL,\n\t`confirmed` integer DEFAULT 0 NOT NULL,\n\t`pending` integer DEFAULT 0 NOT NULL,\n\tPRIMARY KEY(`tenant_id`, `item_id`)\n);\n--> statement-breakpoint\nCREATE TABLE `stock_items` (\n\t`tenant_id` text NOT NULL,\n\t`item_id` text NOT NULL,\n\t`name` text NOT NULL,\n\t`active` integer NOT NULL,\n\tPRIMARY KEY(`tenant_id`, `item_id`)\n);\n--> statement-breakpoint\nCREATE TABLE `stock_movements` (\n\t`tenant_id` text NOT NULL,\n\t`operation_id` text NOT NULL,\n\t`actor_id` text NOT NULL,\n\t`item_id` text NOT NULL,\n\t`delta` integer NOT NULL,\n\t`recorded_at` integer NOT NULL,\n\t`server_seq` integer,\n\t`state` text NOT NULL,\n\tPRIMARY KEY(`tenant_id`, `operation_id`)\n);\n--> statement-breakpoint\nCREATE TABLE `outbox` (\n\t`tenant_id` text NOT NULL,\n\t`operation_id` text NOT NULL,\n\t`actor_id` text NOT NULL,\n\t`payload` text NOT NULL,\n\t`state` text NOT NULL,\n\t`reason` text,\n\tPRIMARY KEY(`tenant_id`, `operation_id`)\n);\n--> statement-breakpoint\nCREATE TABLE `sync_metadata` (\n\t`tenant_id` text PRIMARY KEY NOT NULL,\n\t`cursor` integer DEFAULT 0 NOT NULL,\n\t`verified_at` integer NOT NULL,\n\t`status` text DEFAULT 'offline' NOT NULL\n);\n"
  },
  {
    "id": "0001_sweet_mindworm",
    "sql": "ALTER TABLE `sync_metadata` ADD `blocked` integer DEFAULT false NOT NULL;"
  },
  {
    "id": "0002_skinny_killer_shrike",
    "sql": "ALTER TABLE `outbox` ADD `kind` text DEFAULT 'stock.adjustment.v1' NOT NULL;--> statement-breakpoint\nALTER TABLE `outbox` ADD `sequence` integer DEFAULT 0 NOT NULL;--> statement-breakpoint\nUPDATE `outbox` SET `sequence` = rowid;--> statement-breakpoint\nCREATE INDEX `outbox_drain` ON `outbox` (`tenant_id`,`kind`,`state`,`sequence`);--> statement-breakpoint\nALTER TABLE `sync_metadata` ADD `last_seen_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint\nALTER TABLE `sync_metadata` ADD `clock_blocked` integer DEFAULT false NOT NULL;\n"
  },
  {
    "id": "0003_open_master_mold",
    "sql": "ALTER TABLE `sync_metadata` ADD `enqueue_sequence` integer DEFAULT 0 NOT NULL;--> statement-breakpoint\nUPDATE `sync_metadata` SET `enqueue_sequence` = (SELECT coalesce(max(sequence), 0) FROM outbox WHERE outbox.tenant_id = sync_metadata.tenant_id);\n"
  },
  {
    "id": "0004_early_gideon",
    "sql": "PRAGMA foreign_keys=OFF;--> statement-breakpoint\nCREATE TABLE `__new_sync_metadata` (\n\t`tenant_id` text NOT NULL,\n\t`feature_id` text DEFAULT 'inventory-example' NOT NULL,\n\t`cursor` integer DEFAULT 0 NOT NULL,\n\t`verified_at` integer NOT NULL,\n\t`status` text DEFAULT 'offline' NOT NULL,\n\t`blocked` integer DEFAULT false NOT NULL,\n\t`last_seen_at` integer DEFAULT 0 NOT NULL,\n\t`clock_blocked` integer DEFAULT false NOT NULL,\n\t`enqueue_sequence` integer DEFAULT 0 NOT NULL,\n\tPRIMARY KEY(`tenant_id`, `feature_id`)\n);\n--> statement-breakpoint\nINSERT INTO `__new_sync_metadata`(\"tenant_id\", \"feature_id\", \"cursor\", \"verified_at\", \"status\", \"blocked\", \"last_seen_at\", \"clock_blocked\", \"enqueue_sequence\") SELECT \"tenant_id\", 'inventory-example', \"cursor\", \"verified_at\", \"status\", \"blocked\", \"last_seen_at\", \"clock_blocked\", \"enqueue_sequence\" FROM `sync_metadata`;--> statement-breakpoint\nDROP TABLE `sync_metadata`;--> statement-breakpoint\nALTER TABLE `__new_sync_metadata` RENAME TO `sync_metadata`;--> statement-breakpoint\nPRAGMA foreign_keys=ON;\n"
  },
  {
    "id": "0005_entity",
    "sql": "ALTER TABLE `outbox` ADD `evidence_id` text;\n--> statement-breakpoint\nALTER TABLE `sync_metadata` ADD `revoked_at` integer;\n--> statement-breakpoint\nALTER TABLE `sync_metadata` ADD `evidence_expires_at` integer;\n"
  },
  {
    "id": "0006_generic_shared_defaults",
    "sql": "PRAGMA foreign_keys=OFF;--> statement-breakpoint\nCREATE TABLE `__new_outbox` (\n\t`tenant_id` text NOT NULL,\n\t`operation_id` text NOT NULL,\n\t`actor_id` text NOT NULL,\n\t`payload` text NOT NULL,\n\t`state` text NOT NULL,\n\t`reason` text,\n\t`evidence_id` text,\n\t`kind` text NOT NULL,\n\t`sequence` integer DEFAULT 0 NOT NULL,\n\tPRIMARY KEY(`tenant_id`, `operation_id`)\n);\n--> statement-breakpoint\nINSERT INTO `__new_outbox`(\"tenant_id\", \"operation_id\", \"actor_id\", \"payload\", \"state\", \"reason\", \"evidence_id\", \"kind\", \"sequence\") SELECT \"tenant_id\", \"operation_id\", \"actor_id\", \"payload\", \"state\", \"reason\", \"evidence_id\", \"kind\", \"sequence\" FROM `outbox`;--> statement-breakpoint\nDROP TABLE `outbox`;--> statement-breakpoint\nALTER TABLE `__new_outbox` RENAME TO `outbox`;--> statement-breakpoint\nPRAGMA foreign_keys=ON;--> statement-breakpoint\nCREATE INDEX `outbox_drain` ON `outbox` (`tenant_id`,`kind`,`state`,`sequence`);--> statement-breakpoint\nCREATE TABLE `__new_sync_metadata` (\n\t`tenant_id` text NOT NULL,\n\t`feature_id` text NOT NULL,\n\t`cursor` integer DEFAULT 0 NOT NULL,\n\t`verified_at` integer NOT NULL,\n\t`status` text DEFAULT 'offline' NOT NULL,\n\t`blocked` integer DEFAULT false NOT NULL,\n\t`last_seen_at` integer DEFAULT 0 NOT NULL,\n\t`clock_blocked` integer DEFAULT false NOT NULL,\n\t`enqueue_sequence` integer DEFAULT 0 NOT NULL,\n\t`revoked_at` integer,\n\t`evidence_expires_at` integer,\n\tPRIMARY KEY(`tenant_id`, `feature_id`)\n);\n--> statement-breakpoint\nINSERT INTO `__new_sync_metadata`(\"tenant_id\", \"feature_id\", \"cursor\", \"verified_at\", \"status\", \"blocked\", \"last_seen_at\", \"clock_blocked\", \"enqueue_sequence\", \"revoked_at\", \"evidence_expires_at\") SELECT \"tenant_id\", \"feature_id\", \"cursor\", \"verified_at\", \"status\", \"blocked\", \"last_seen_at\", \"clock_blocked\", \"enqueue_sequence\", \"revoked_at\", \"evidence_expires_at\" FROM `sync_metadata`;--> statement-breakpoint\nDROP TABLE `sync_metadata`;--> statement-breakpoint\nALTER TABLE `__new_sync_metadata` RENAME TO `sync_metadata`;"
  },
  {
    "id": "0007_ambitious_magneto",
    "sql": "ALTER TABLE `outbox` ADD `evidence_attempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint\nALTER TABLE `outbox` ADD `evidence_retry_at` integer DEFAULT 0 NOT NULL;\n--> statement-breakpoint\nUPDATE `sync_metadata` SET `evidence_expires_at` = NULL;\n"
  },
  {
    "id": "0008_rich_senator_kelly",
    "sql": "CREATE TABLE `remote_keys` (\n\t`stream_key` text PRIMARY KEY NOT NULL,\n\t`cursor` text,\n\t`exhausted` integer DEFAULT false NOT NULL,\n\t`updated_at` integer NOT NULL\n);\n"
  }
] as const;
