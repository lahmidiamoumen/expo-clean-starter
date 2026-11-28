import { randomUUID } from 'node:crypto';
import { stockFixture, tenantId, actorId, itemId } from '../support/stock';
import { applyChanges } from '../../src/modules/stock/data/local/reconcile';
import { StockSyncEngine } from '../../src/modules/stock/data/sync/StockSyncEngine';
import { evidenceRetentionMs } from '../../src/modules/stock/data/stockProtocol';

it('acknowledges only the stock outbox entry when another feature uses the same operation ID', async () => {
  const f = stockFixture();
  try {
    const operation = { operationId: randomUUID(), tenantId, actorId, itemId, delta: 3, recordedAt: Date.now() };
    f.native.prepare('INSERT INTO outbox(tenant_id,operation_id,actor_id,payload,state,kind) VALUES(?,?,?,?,?,?)')
      .run(tenantId, operation.operationId, actorId, '{}', 'pending', 'notes.update.v1');
    const receipt = await f.source.push(operation);
    if (!receipt.ok) throw new Error('Expected a movement receipt');
    applyChanges(f.database, tenantId, [{ kind: 'movement', seq: receipt.value.seq, movement: receipt.value }]);
    f.store.changed();
    expect(f.repository.snapshot().items[0]?.onHand).toBe(3);
    expect(f.store.count('pending')).toBe(0);
    expect(f.native.prepare('SELECT kind FROM outbox WHERE operation_id=?').all(operation.operationId))
      .toEqual([{ kind: 'notes.update.v1' }]);
  } finally { f.close(); }
});

it('retains unparseable revoked evidence until its original retention deadline', async () => {
  let now = Date.now();
  const f = stockFixture(undefined, () => now);
  try {
    await f.repository.record(itemId, -1);
    const operation = f.store.pending()[0];
    if (!operation) throw new Error('Expected a pending movement');
    f.native.prepare('UPDATE outbox SET payload=? WHERE operation_id=?').run('{damaged', operation.operationId);
    f.store.blockActor(actorId, now);
    const expiry = now + evidenceRetentionMs;
    const engine = new StockSyncEngine(f.store, f.source, undefined, () => now);
    expect(await engine.synchronize()).toBe('pending');
    expect(f.store.reviewReport()).toEqual([expect.objectContaining({ payload: '{damaged', evidenceId: null })]);
    expect(f.repository.snapshot().items).toEqual([]);
    expect(f.repository.snapshot().readOnly).toBe(true);
    now = expiry - 1;
    expect(await engine.synchronize()).toBe('pending');
    expect(f.store.metadata().evidenceExpiresAt).toBe(expiry);
    expect(f.store.reviewReport()).toHaveLength(1);
    now = expiry;
    expect(await engine.synchronize()).toBe('revoked');
    expect(f.store.reviewReport()).toEqual([]);
  } finally { f.close(); }
});
