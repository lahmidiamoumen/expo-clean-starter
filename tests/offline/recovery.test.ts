import { randomUUID } from 'node:crypto';
import { stockFixture, tenantId, actorId, itemId } from '../support/stock';
import { StockSyncEngine } from '../../src/modules/stock/data/sync/StockSyncEngine';
import { applyChanges, applySnapshot } from '../../src/modules/stock/data/local/reconcile';
import { OfflineFirstStockRepository } from '../../src/modules/stock/data/OfflineFirstStockRepository';

it('applies a pulled page and its cursor atomically', () => {
  const f = stockFixture();
  try {
    expect(() =>
      applyChanges(
        f.database,
        tenantId,
        [
          { kind: 'catalog', seq: 2, item: { itemId, name: 'Changed', active: true } },
          {
            kind: 'movement',
            seq: 3,
            movement: {
              tenantId: randomUUID(),
              actorId,
              itemId,
              operationId: randomUUID(),
              delta: 1,
              recordedAt: Date.now(),
              seq: 3,
            },
          },
        ],
        3,
      ),
    ).toThrow('Remote tenant mismatch');
    expect(f.store.metadata().cursor).toBe(0);
    expect(f.store.rows()[0]?.name).toBe('Item');
  } finally {
    f.close();
  }
});
it('distinguishes a local reconciliation integrity failure from network offline', async () => {
  const f = stockFixture();
  try {
    f.source.pull = () =>
      Promise.resolve({
        ok: true,
        value: {
          cursor: 2,
          serverTime: Date.now(),
          changes: [
            {
              kind: 'movement' as const,
              seq: 2,
              movement: {
                tenantId: randomUUID(),
                actorId,
                itemId,
                operationId: randomUUID(),
                delta: 1,
                recordedAt: Date.now(),
                seq: 2,
              },
            },
          ],
        },
      });
    await new StockSyncEngine(f.store, f.source).synchronize();
    expect(f.repository.snapshot().status).toBe('integrity-error');
  } finally {
    f.close();
  }
});
it('keeps conflicting idempotency payloads for review', async () => {
  const f = stockFixture();
  try {
    await f.repository.record(itemId, -1);
    const operation = f.store.pending()[0];
    if (!operation) throw new Error('Missing operation');
    await f.source.push({ ...operation, delta: 2 });
    await new StockSyncEngine(f.store, f.source).synchronize();
    expect(f.store.reviewReport()).toHaveLength(1);
    expect(f.repository.snapshot().items[0]?.onHand).toBe(-1);
  } finally {
    f.close();
  }
});
it('waits for an in-flight sync and leaves its unacknowledged operation replayable', async () => {
  const f = stockFixture();
  try {
    await f.repository.record(itemId, 1);
    const operation = f.store.pending()[0];
    if (!operation) throw new Error('Missing operation');
    const original = f.source.push.bind(f.source);
    const response = await original(operation);
    let finish: ((value: typeof response) => void) | undefined;
    f.source.push = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    const engine = new StockSyncEngine(f.store, f.source);
    const running = engine.synchronize();
    await Promise.resolve();
    await Promise.resolve();
    const stopped = engine.stop();
    if (!finish) throw new Error('Expected in-flight request');
    finish(response);
    await Promise.all([running, stopped]);
    expect(f.store.count('pending')).toBe(1);
    f.source.push = original;
    await new StockSyncEngine(f.store, f.source).synchronize();
    expect(f.repository.snapshot().pending).toBe(0);
    expect(f.repository.snapshot().items[0]?.onHand).toBe(1);
  } finally {
    f.close();
  }
});
it('retains unresolved writes when snapshot compaction is attempted', async () => {
  const f = stockFixture();
  try {
    await f.repository.record(itemId, 1);
    expect(() =>
      applySnapshot(f.database, tenantId, { cursor: 10, items: [], balances: [], serverTime: Date.now() }),
    ).toThrow('Unresolved outbox');
    expect(f.store.count('pending')).toBe(1);
    expect(f.repository.snapshot().items[0]?.onHand).toBe(1);
  } finally {
    f.close();
  }
});
it('enforces staff access and locks a closed repository', async () => {
  const f = stockFixture();
  const staff = new OfflineFirstStockRepository(f.store, { userId: actorId, tenantId, role: 'staff' }, randomUUID);
  try {
    expect(await staff.record(itemId, 1)).toEqual({ ok: false, error: 'read-only' });
    staff.close();
    expect(staff.snapshot().readOnly).toBe(true);
    expect(await staff.record(itemId, 1)).toEqual({ ok: false, error: 'read-only' });
    expect(await f.repository.record(randomUUID(), 1)).toEqual({ ok: false, error: 'unknown-item' });
  } finally {
    staff.close();
    f.close();
  }
});
