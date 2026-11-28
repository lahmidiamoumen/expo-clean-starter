import { deleteDatabaseAsync, openDatabaseSync } from 'expo-sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { prepareWorkspaceKey } from './workspaceKey';
import type { LocalDatabase } from './types';
import { migrate } from './migrate';

export async function openWorkspaceDatabase(
  schema: Record<string, unknown>,
  namespace: string,
  options: { protectKey?: boolean } = {},
) {
  if (!/^[a-zA-Z0-9_-]{1,160}$/.test(namespace)) throw new Error('Invalid database namespace.');
  const keys = await prepareWorkspaceKey(namespace, options.protectKey ?? false);
  const client = openDatabaseSync(namespace + '.db', { useNewConnection: true });
  let closed = false;
  try {
    if (!client.getFirstSync<{ cipher_version: string }>('PRAGMA cipher_version')) {
      throw new Error('SQLCipher is required. Install a native development build.');
    }
    client.execSync('PRAGMA key = "x\'' + keys.key + '\'";');
    client.getFirstSync('SELECT count(*) FROM sqlite_master');
    await keys.persist();
    client.execSync('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
    migrate(client);
    const database: LocalDatabase = drizzle(client, { schema });
    const close = () => {
      if (!closed) {
        client.closeSync();
        closed = true;
      }
    };
    return {
      database,
      close,
      destroy: async () => {
        close();
        await deleteDatabaseAsync(namespace + '.db');
        await keys.destroy();
      },
    };
  } catch (error) {
    client.closeSync();
    throw error;
  }
}
