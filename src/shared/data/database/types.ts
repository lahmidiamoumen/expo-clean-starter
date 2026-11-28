import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
/** Common synchronous Drizzle surface. Schema assembly belongs to composition-root. */
export type LocalDatabase = Pick<
  BaseSQLiteDatabase<'sync', unknown, Record<string, unknown>>,
  'select' | 'insert' | 'update' | 'delete' | 'transaction' | 'run'
>;
