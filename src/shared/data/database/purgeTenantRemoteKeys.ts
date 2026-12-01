import type { LocalDatabase } from './types';
import { createRemoteKeysStore } from '../paging/remote/RemoteKeysStore';

export function purgeTenantRemoteKeys(database: LocalDatabase, tenantId: string) {
  const keys = createRemoteKeysStore(database);
  database.transaction((transaction) => keys.deleteTenantInTransaction(transaction, tenantId));
}
