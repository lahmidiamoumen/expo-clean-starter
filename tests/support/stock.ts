import { randomUUID } from 'node:crypto';
import { StockLocalStore } from '../../src/modules/stock/data/local/StockLocalStore';
import { OfflineFirstStockRepository } from '../../src/modules/stock/data/OfflineFirstStockRepository';
import { applyChanges } from '../../src/modules/stock/data/local/reconcile';
import { InMemoryStockSource } from '../fakes/InMemoryStockSource';
import { openLocal } from './database';
export const tenantId = '20000000-0000-4000-8000-000000000001';
export const actorId = '10000000-0000-4000-8000-000000000001';
export const itemId = '30000000-0000-4000-8000-000000000001';
export function stockFixture(path?: string, clock = Date.now) {
  const local = openLocal(path);
  const store = new StockLocalStore(local.database, tenantId);
  store.initialize(clock());
  applyChanges(local.database, tenantId, [{ kind: 'catalog', seq: 1, item: { itemId, name: 'Item', active: true } }]);
  const repository = new OfflineFirstStockRepository(
    store,
    { userId: actorId, tenantId, role: 'owner' },
    randomUUID,
    clock,
  );
  const source = new InMemoryStockSource(tenantId, actorId, [{ itemId, name: 'Item', active: true }]);
  return {
    ...local,
    store,
    repository,
    source,
    itemId,
    close: () => {
      repository.close();
      local.close();
    },
  };
}
