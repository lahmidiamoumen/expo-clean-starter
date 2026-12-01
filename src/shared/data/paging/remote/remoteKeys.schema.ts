import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// Reserved by immutable local migration 0008; no current feature uses this table.
export const remoteKeys = sqliteTable('remote_keys', {
  streamKey: text('stream_key').primaryKey(),
  cursor: text('cursor'),
  exhausted: integer('exhausted', { mode: 'boolean' }).notNull().default(false),
  updatedAt: integer('updated_at').notNull(),
});
