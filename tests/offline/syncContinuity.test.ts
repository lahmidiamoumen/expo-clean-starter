import { stockFixture, itemId } from '../support/stock';
import { StockSyncEngine } from '../../src/modules/stock/data/sync/StockSyncEngine';
import { failure } from '../../src/shared/domain/Result';
import { applyChanges } from '../../src/modules/stock/data/local/reconcile';

it('backs off failed evidence independently while pushing and pulling normal work', async () => {
  let now = Date.now();
  const f = stockFixture(undefined, () => now);
  try {
    await f.repository.record(itemId, 1);
    const operation = f.store.pending()[0];
    if (!operation) throw new Error('Expected operation');
    f.store.quarantine(operation.operationId, 'invalid-operation');
    const upload = jest.fn(() => Promise.resolve(failure('unavailable')));
    f.source.submitEvidence = upload;
    await f.repository.record(itemId, 2);
    await new StockSyncEngine(f.store, f.source, undefined, () => now).synchronize();
    expect(f.store.count('pending')).toBe(0);
    expect(f.store.count('quarantined')).toBe(1);
    expect(f.repository.snapshot().status).toBe('online');
    expect(upload).toHaveBeenCalledTimes(1);
    const row = f.store.reviewReport()[0];
    expect(row?.evidenceAttempts).toBe(1);
    await new StockSyncEngine(f.store, f.source, undefined, () => now).synchronize();
    expect(upload).toHaveBeenCalledTimes(1);
    now = row?.evidenceRetryAt ?? now;
    await new StockSyncEngine(f.store, f.source, undefined, () => now).synchronize();
    expect(upload).toHaveBeenCalledTimes(2);
  } finally {
    f.close();
  }
});

it('retains revoked evidence beyond thirty days when the server has no receipt', async () => {
  let now = Date.now();
  const f = stockFixture(undefined, () => now);
  try {
    await f.repository.record(itemId, -1);
    f.source.revoked = true;
    f.source.submitEvidence = () => Promise.resolve(failure('unavailable'));
    const engine = new StockSyncEngine(f.store, f.source, undefined, () => now);
    expect(await engine.synchronize()).toBe('pending');
    now += 31 * 86400000;
    expect(await engine.synchronize()).toBe('pending');
    expect(f.store.reviewReport()).toHaveLength(1);
    expect(f.store.metadata().evidenceExpiresAt).toBeNull();
    expect(f.repository.snapshot().readOnly).toBe(true);
  } finally {
    f.close();
  }
});

it('classifies a full disk as retryable storage failure', async () => {
  const f = stockFixture();
  try {
    jest.spyOn(f.store, 'status').mockImplementationOnce(() => {
      throw new Error('SQLITE_FULL: database or disk is full');
    });
    const engine = new StockSyncEngine(f.store, f.source);
    expect(await engine.synchronize()).toBe('pending');
    expect(f.repository.snapshot().status).toBe('storage-unavailable');
    await engine.synchronize();
    expect(f.repository.snapshot().status).toBe('online');
  } finally {
    f.close();
  }
});

it('ignores an unsupported change while atomically recording the page cursor', () => {
  const f = stockFixture();
  try {
    applyChanges(f.database, f.store.tenantId, [{ kind: 'unknown', seq: 2 }], 2);
    expect(f.store.metadata().cursor).toBe(2);
    expect(f.store.rows()[0]?.name).toBe('Item');
  } finally {
    f.close();
  }
});
