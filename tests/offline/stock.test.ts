import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { stockFixture, tenantId, actorId, itemId } from '../support/stock';
import { stockRepositoryContract } from '../invariants/contracts/stockRepository.contract';
import { remoteStockSourceContract } from '../invariants/contracts/remoteStockSource.contract';
import { StockSyncEngine } from '../../src/modules/stock/data/sync/StockSyncEngine';
import { StockLocalStore } from '../../src/modules/stock/data/local/StockLocalStore';
import { OfflineFirstStockRepository } from '../../src/modules/stock/data/OfflineFirstStockRepository';
import { failure } from '../../src/shared/domain/Result';

stockRepositoryContract(() => {
  const f = stockFixture();
  return {
    ...f,
    failOutbox: () =>
      f.native.exec(
        "CREATE TRIGGER reject_queue BEFORE INSERT ON outbox BEGIN SELECT RAISE(ABORT,'disk failure'); END",
      ),
    countMovements: () => Number(f.native.prepare('SELECT count(*) AS n FROM stock_movements').get()?.n),
    countOutbox: () => Number(f.native.prepare('SELECT count(*) AS n FROM outbox').get()?.n),
  };
});
remoteStockSourceContract('in-memory remote contract', () => {
  const f = stockFixture();
  const source = f.source;
  f.close();
  return Promise.resolve({
    source,
    operation: { tenantId, actorId, itemId, operationId: randomUUID(), delta: -2, recordedAt: Date.now() },
  });
});
it('retains pending operations across restart and reconciles a lost acknowledgement once', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'offline-restart-'));
  let f = stockFixture(join(dir, 'stock.db'));
  try {
    await f.repository.record(itemId, -2);
    const remote = f.source;
    const pending = f.store.pending()[0];
    if (!pending) throw new Error('Expected pending movement.');
    await remote.push(pending);
    f.close();
    f = stockFixture(join(dir, 'stock.db'));
    expect(f.repository.snapshot().pending).toBe(1);
    await new StockSyncEngine(f.store, remote).synchronize();
    expect(f.repository.snapshot().items[0]?.onHand).toBe(-2);
    expect(f.repository.snapshot().pending).toBe(0);
    await new StockSyncEngine(f.store, remote).synchronize();
    expect(f.repository.snapshot().items[0]?.onHand).toBe(-2);
  } finally {
    f.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
it('backs up a revoked write as server evidence before purging the tenant cache', async () => {
  const f = stockFixture();
  try {
    f.source.available = false;
    await f.repository.record(itemId, -1);
    const engine = new StockSyncEngine(f.store, f.source);
    await engine.synchronize();
    expect(f.repository.snapshot().pending).toBe(1);
    f.source.available = true;
    f.source.revoked = true;
    await engine.synchronize();
    expect(f.repository.snapshot().quarantined).toBe(0);
    expect(f.repository.snapshot().items).toEqual([]);
    expect(f.repository.snapshot().readOnly).toBe(true);
    expect(f.store.metadata().status).toBe('revoked');
  } finally {
    f.close();
  }
});
it('keeps only encrypted rejected evidence when revocation evidence cannot be uploaded', async () => {
  const f = stockFixture();
  try {
    await f.repository.record(itemId, -1);
    f.source.revoked = true;
    f.source.submitEvidence = () => Promise.resolve(failure('unavailable'));
    await new StockSyncEngine(f.store, f.source).synchronize();
    expect(f.repository.snapshot().items).toEqual([]);
    expect(f.repository.snapshot().quarantined).toBe(1);
    expect(f.repository.snapshot().readOnly).toBe(true);
    expect(f.store.metadata().evidenceExpiresAt).toBeNull();
  } finally {
    f.close();
  }
});
it('preserves an unsubmitted evidence vault beyond thirty days until upload or explicit deletion', async () => {
  let now = 1_000_000;
  const f = stockFixture(undefined, () => now);
  try {
    await f.repository.record(itemId, -1);
    f.source.revoked = true;
    f.source.submitEvidence = () => Promise.resolve(failure('unavailable'));
    await new StockSyncEngine(f.store, f.source, undefined, () => now).synchronize();
    now += 30 * 24 * 60 * 60 * 1000;
    expect(await new StockSyncEngine(f.store, f.source, undefined, () => now).synchronize()).toBe('pending');
    expect(f.store.reviewReport()).toHaveLength(1);
    expect(f.store.reviewReport()[0]?.payload).toContain('"delta":-1');
  } finally {
    f.close();
  }
});
it('clears a rejected movement contribution after the immutable owner decision is pulled', async () => {
  const f = stockFixture();
  try {
    await f.repository.record(itemId, -1);
    const operation = f.store.pending()[0];
    if (!operation) throw new Error('Expected operation');
    f.source.push = () => Promise.resolve(failure('invalid-operation'));
    await new StockSyncEngine(f.store, f.source).synchronize();
    expect(f.repository.snapshot().items[0]?.onHand).toBe(-1);
    f.source.resolveEvidence(operation.operationId, 'rejected');
    await new StockSyncEngine(f.store, f.source).synchronize();
    expect(f.repository.snapshot().items[0]?.onHand).toBe(0);
    expect(f.repository.snapshot().quarantined).toBe(0);
  } finally {
    f.close();
  }
});
it('isolates tenant rows and prohibits writing after 24 hours', async () => {
  let now = Date.now();
  const f = stockFixture(undefined, () => now);
  const other = new StockLocalStore(f.database, randomUUID());
  other.initialize(now);
  const repository = new OfflineFirstStockRepository(
    other,
    { tenantId: other.tenantId, userId: actorId, role: 'owner' },
    randomUUID,
  );
  try {
    await f.repository.record(itemId, 1);
    expect(repository.snapshot().items).toEqual([]);
    expect(repository.snapshot().pending).toBe(0);
    now += 86400000;
    expect(await f.repository.record(itemId, 1)).toEqual({ ok: false, error: 'read-only' });
  } finally {
    repository.close();
    f.close();
  }
});
it('serializes overlapping sync calls', async () => {
  const f = stockFixture();
  try {
    await f.repository.record(itemId, 2);
    const engine = new StockSyncEngine(f.store, f.source);
    await Promise.all([engine.synchronize(), engine.synchronize()]);
    expect(f.repository.snapshot().items[0]?.onHand).toBe(2);
    expect(f.repository.snapshot().pending).toBe(0);
  } finally {
    f.close();
  }
});
