import type { SQLiteDatabase } from 'expo-sqlite';
import { localMigrations } from './migrations.generated';
export function migrate(client: Pick<SQLiteDatabase, 'execSync' | 'getFirstSync' | 'runSync'>) {
  client.execSync('CREATE TABLE IF NOT EXISTS _local_migrations (id TEXT PRIMARY KEY NOT NULL)');
  for (const migration of localMigrations) {
    if (client.getFirstSync('SELECT id FROM _local_migrations WHERE id=?', migration.id)) continue;
    client.execSync('BEGIN IMMEDIATE');
    try {
      client.execSync(migration.sql);
      client.runSync('INSERT INTO _local_migrations(id) VALUES(?)', migration.id);
      client.execSync('COMMIT');
    } catch (error) {
      client.execSync('ROLLBACK');
      throw error;
    }
  }
}
