import { eq, sql } from 'drizzle-orm';
import type { LocalDatabase } from '../../database/types';
import { remoteKeys } from './remoteKeys.schema';

export interface RemoteKeyRecord {
  readonly cursor: string | null;
  readonly exhausted: boolean;
  readonly updatedAt: number;
}

export interface RemoteKeysStore {
  read(streamKey: string): RemoteKeyRecord | undefined;
  /** Call inside the same transaction that upserts the page's entity rows. */
  writeInTransaction(transaction: Pick<LocalDatabase, 'insert'>, streamKey: string, record: RemoteKeyRecord): void;
  deleteTenantInTransaction(transaction: Pick<LocalDatabase, 'delete'>, tenantId: string): void;
}

export function createRemoteKeysStore(database: LocalDatabase): RemoteKeysStore {
  return {
    read(streamKey) {
      const row = database.select().from(remoteKeys).where(eq(remoteKeys.streamKey, streamKey)).get();
      return row ? { cursor: row.cursor, exhausted: row.exhausted, updatedAt: row.updatedAt } : undefined;
    },
    writeInTransaction(transaction, streamKey, record) {
      transaction
        .insert(remoteKeys)
        .values({ streamKey, ...record })
        .onConflictDoUpdate({
          target: remoteKeys.streamKey,
          set: { cursor: record.cursor, exhausted: record.exhausted, updatedAt: record.updatedAt },
        })
        .run();
    },
    deleteTenantInTransaction(transaction, tenantId) {
      transaction
        .delete(remoteKeys)
        .where(sql`substr(${remoteKeys.streamKey}, 1, length(${tenantId}) + 1) = ${tenantId + ':'}`)
        .run();
    },
  };
}
