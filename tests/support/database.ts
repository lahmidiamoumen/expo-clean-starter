import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { stockSchema } from '../../src/composition-root/stockSchema';
import { migrate } from '../../src/shared/data/database/migrate';

/** Adapt Node SQLite to the synchronous client protocol used by Drizzle's Expo driver. */
export function createTestExpoSqliteClient(native: DatabaseSync): SQLiteDatabase {
  const client = {
    execSync: (sql: string) => native.exec(sql),
    runSync(sql: string, ...values: SQLInputValue[]) {
      return native.prepare(sql).run(...values);
    },
    getFirstSync(sql: string, ...values: SQLInputValue[]) {
      return native.prepare(sql).get(...values);
    },
    prepareSync(sql: string) {
      const statement = native.prepare(sql);
      return {
        executeSync(params: SQLInputValue[]) {
          statement.setReturnArrays(false);
          const rows = statement.columns().length ? statement.all(...params) : [];
          const result = statement.columns().length ? { changes: 0, lastInsertRowid: 0 } : statement.run(...params);
          return {
            changes: result.changes,
            lastInsertRowId: result.lastInsertRowid,
            getAllSync: () => rows,
            getFirstSync: () => rows[0] ?? null,
          };
        },
        executeForRawResultSync(params: SQLInputValue[]) {
          statement.setReturnArrays(true);
          return { getAllSync: () => statement.all(...params) };
        },
      };
    },
  };
  return client as unknown as SQLiteDatabase;
}

/** Real SQLite, executing through Drizzle's Expo driver with its synchronous client protocol. */
export function openLocal(path = ':memory:') {
  const native = new DatabaseSync(path);
  const expo = createTestExpoSqliteClient(native);
  migrate(expo);
  return { database: drizzle(expo, { schema: stockSchema }), native, close: () => native.close() };
}
