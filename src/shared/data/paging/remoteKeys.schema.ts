import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const remoteKeys = sqliteTable('remote_keys', {
  streamKey: text('stream_key').primaryKey(),
  cursor: text('cursor'),
  exhausted: integer('exhausted', { mode: 'boolean' }).notNull().default(false),
  updatedAt: integer('updated_at').notNull(),
});
