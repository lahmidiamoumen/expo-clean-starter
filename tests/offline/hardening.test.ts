import { randomUUID } from 'node:crypto';
import { stockFixture, itemId, tenantId } from '../support/stock';
import { StockSyncEngine } from '../../src/modules/stock/data/sync/StockSyncEngine';
import { applyChanges } from '../../src/modules/stock/data/local/reconcile';
import { recordStockAdjustment } from '../../src/modules/stock/application/use-cases/RecordStockAdjustment';
import { stockFeatureId, stockOperationKind } from '../../src/modules/stock/data/stockProtocol';

it('uses one protocol identity across local storage and sync', () => {
  expect(stockFeatureId).toBe('inventory-example');
  expect(stockOperationKind).toBe('stock.adjustment.v1');
  const f = stockFixture();
  try {
    f.store.blockActor(undefined, Date.now());
    expect(f.store.metadata().evidenceExpiresAt).toBeNull();
  } finally {
    f.close();
  }
});
it('never moves the authenticated verification clock backwards', () => {
  const f = stockFixture();
  try {
    const original = f.store.metadata().verifiedAt;
    f.store.verified(original - 1000, original + 1000);
    expect(f.store.metadata().verifiedAt).toBe(original);
  } finally {
    f.close();
  }
});

it('quarantines malformed payloads and continues draining valid operations in enqueue order', async () => {
  const f = stockFixture();
  try {
    await f.repository.record(itemId, 1);
    await f.repository.record(itemId, 2);
    await f.repository.record(itemId, 3);
    const ids = f.store.pending().map((op) => op.operationId);
    f.native.prepare('UPDATE outbox SET payload=? WHERE operation_id=?').run('{broken', ids[0] ?? '');
    expect(f.store.pending().map((op) => op.delta)).toEqual([2, 3]);
    await new StockSyncEngine(f.store, f.source).synchronize();
    expect(f.repository.snapshot().pending).toBe(0);
    expect(f.repository.snapshot().quarantined).toBe(1);
    expect(f.repository.item(itemId)?.onHand).toBe(6);
  } finally {
    f.close();
  }
});
it('does not parse a different feature operation', () => {
  const f = stockFixture();
  try {
    f.native
      .prepare('INSERT INTO outbox(tenant_id,operation_id,actor_id,payload,state,kind) VALUES(?,?,?,?,?,?)')
      .run(tenantId, randomUUID(), randomUUID(), '{}', 'pending', 'notes.update.v1');
    expect(f.store.pending()).toEqual([]);
    expect(f.store.reviewReport()).toEqual([]);
  } finally {
    f.close();
  }
});
it('pages the full active catalog and validates a write independently of the current page', async () => {
  const f = stockFixture();
  try {
    const items = Array.from({ length: 205 }, (_, i) => ({
      itemId: randomUUID(),
      name: 'Z' + String(i).padStart(3, '0'),
      active: true,
    }));
    applyChanges(
      f.database,
      tenantId,
      items.map((item, i) => ({ kind: 'catalog', seq: i + 2, item })),
    );
    f.store.changed();
    const list = f.repository.observeCatalog('', { pageSize: 200 });
    const stopList = list.subscribe(() => {});
    expect(list.getSnapshot().items).toHaveLength(200);
    expect(list.getSnapshot().hasMore).toBe(true);
    expect((await recordStockAdjustment(f.repository, items[204]?.itemId ?? '', 1)).ok).toBe(true);
    list.loadMore();
    expect(list.getSnapshot().items).toHaveLength(206);
    expect(list.getSnapshot().hasMore).toBe(false);
    applyChanges(f.database, tenantId, [{ kind: 'catalog', seq: 208, item: { itemId, name: 'Item', active: false } }]);
    f.store.changed();
    expect(list.getSnapshot().items.some((item) => item.itemId === itemId)).toBe(false);
    stopList();
  } finally {
    f.close();
  }
});
it('keeps syncing visible when the bounded work budget is exhausted', async () => {
  const f = stockFixture();
  try {
    let cursor = 2;
    const serverTime = f.store.metadata().verifiedAt + 10_000;
    f.source.pull = () =>
      Promise.resolve({
        ok: true,
        value: {
          cursor: ++cursor,
          serverTime,
          changes: [{ kind: 'catalog' as const, seq: cursor, item: { itemId, name: 'Item', active: true } }],
        },
      });
    await new StockSyncEngine(f.store, f.source, undefined, () => serverTime).synchronize();
    expect(f.repository.snapshot().status).toBe('syncing');
    expect(f.store.metadata().cursor).toBeGreaterThan(10);
    expect(f.store.metadata().verifiedAt).toBe(serverTime);
  } finally {
    f.close();
  }
});
it('retains the clock lock after the clock is moved into the original grace window', async () => {
  let now = Date.now();
  const start = now;
  const f = stockFixture(undefined, () => now);
  try {
    now += 86400000;
    expect((await f.repository.record(itemId, 1)).ok).toBe(false);
    now = start + 1000;
    expect((await f.repository.record(itemId, 1)).ok).toBe(false);
    expect(f.store.metadata().clockBlocked).toBe(true);
    f.store.status('online', now);
    expect((await f.repository.record(itemId, 1)).ok).toBe(true);
  } finally {
    f.close();
  }
});
it('drains multiple batches before reporting online', async () => {
  const f = stockFixture();
  try {
    for (let i = 0; i < 61; i++) await f.repository.record(itemId, 1);
    await new StockSyncEngine(f.store, f.source).synchronize();
    expect(f.repository.snapshot().pending).toBe(0);
    expect(f.repository.snapshot().status).toBe('online');
    expect(f.repository.item(itemId)?.onHand).toBe(61);
  } finally {
    f.close();
  }
});
