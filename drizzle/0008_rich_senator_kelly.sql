CREATE TABLE `remote_keys` (
	`stream_key` text PRIMARY KEY NOT NULL,
	`cursor` text,
	`exhausted` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL
);
