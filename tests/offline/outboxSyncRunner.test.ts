import { OutboxSyncRunner } from '../../src/shared/data/sync/OutboxSyncRunner';
import { OutboxStore } from '../../src/shared/data/sync/OutboxStore';
import type { StockAdjustment } from '../../src/modules/stock/domain/StockAdjustment';
import { itemId, stockFixture, tenantId } from '../support/stock';

const operationId = (index: number) => `50000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

it('drains ordered writes enqueued during the drain in the same runner call', async () => {
  const fixture = stockFixture();
  try {
    for (let index = 0; index < 50; index += 1) {
      expect((await fixture.repository.record(itemId, 1, operationId(index))).ok).toBe(true);
    }
    let changeCount = 0;
    const runner = new OutboxSyncRunner(fixture.database, tenantId, new OutboxStore(fixture.database, tenantId), () => {
      changeCount += 1;
    });
    const uploaded: string[] = [];
    const result = await runner.drain({
      kind: 'stock.adjustment.v1',
      decode: (payload) => JSON.parse(payload) as StockAdjustment,
      upload: async (operation) => {
        uploaded.push(operation.operationId);
        if (uploaded.length === 1) await fixture.repository.record(itemId, 1, operationId(50));
        return { type: 'accepted', receipt: undefined };
      },
      accepted: () => {},
      rejected: () => {},
    });

    expect(result).toEqual({ type: 'drained' });
    expect(uploaded).toEqual(Array.from({ length: 51 }, (_, index) => operationId(index)));
    expect(fixture.store.count('pending')).toBe(0);
    expect(changeCount).toBe(1);
  } finally {
    fixture.close();
  }
});

it('leaves the failed operation pending when upload fails on operation 51', async () => {
  const fixture = stockFixture();
  try {
    for (let index = 0; index < 51; index += 1) {
      expect((await fixture.repository.record(itemId, 1, operationId(index))).ok).toBe(true);
    }
    let changeCount = 0;
    const runner = new OutboxSyncRunner(fixture.database, tenantId, new OutboxStore(fixture.database, tenantId), () => {
      changeCount += 1;
    });
    let attempts = 0;
    const result = await runner.drain({
      kind: 'stock.adjustment.v1',
      decode: (payload) => JSON.parse(payload) as StockAdjustment,
      upload: () => {
        attempts += 1;
        return Promise.resolve(
          attempts === 51
            ? { type: 'retryable_failure', code: 'unavailable', reason: 'network' }
            : { type: 'accepted', receipt: undefined },
        );
      },
      accepted: () => {},
      rejected: () => {},
    });

    expect(result).toEqual({ type: 'retryable_failure', code: 'unavailable', reason: 'network' });
    expect(attempts).toBe(51);
    expect(fixture.store.pending().map((operation) => operation.operationId)).toEqual([operationId(50)]);
    expect(changeCount).toBe(1);
  } finally {
    fixture.close();
  }
});

it('quarantines a durable business rejection and continues with the next FIFO write', async () => {
  const fixture = stockFixture();
  try {
    for (let index = 0; index < 2; index += 1) {
      expect((await fixture.repository.record(itemId, 1, operationId(index))).ok).toBe(true);
    }
    const runner = new OutboxSyncRunner(
      fixture.database,
      tenantId,
      new OutboxStore(fixture.database, tenantId),
      jest.fn(),
    );
    const uploaded: string[] = [];
    const accepted: string[] = [];
    const rejected: string[] = [];
    const result = await runner.drain({
      kind: 'stock.adjustment.v1',
      decode: (payload) => JSON.parse(payload) as StockAdjustment,
      upload: (operation) => {
        uploaded.push(operation.operationId);
        return Promise.resolve(
          uploaded.length === 1
            ? { type: 'durably_rejected', code: 'invalid-operation', reason: 'Invalid movement.' }
            : { type: 'accepted', receipt: undefined },
        );
      },
      accepted: (_transaction, operation) => accepted.push(operation.operationId),
      rejected: (_transaction, operation) => rejected.push(operation.operationId),
    });

    expect(result).toEqual({ type: 'drained' });
    expect(uploaded).toEqual([operationId(0), operationId(1)]);
    expect(rejected).toEqual([operationId(0)]);
    expect(accepted).toEqual([operationId(1)]);
    expect(fixture.native.prepare('SELECT operation_id, state, reason FROM outbox ORDER BY sequence').all()).toEqual([
      { operation_id: operationId(0), state: 'quarantined', reason: 'Invalid movement.' },
    ]);
  } finally {
    fixture.close();
  }
});

it('pauses on access denial and preserves the denied and later writes as pending', async () => {
  const fixture = stockFixture();
  try {
    for (let index = 0; index < 2; index += 1) {
      expect((await fixture.repository.record(itemId, 1, operationId(index))).ok).toBe(true);
    }
    const runner = new OutboxSyncRunner(
      fixture.database,
      tenantId,
      new OutboxStore(fixture.database, tenantId),
      jest.fn(),
    );
    const uploaded: string[] = [];
    const result = await runner.drain({
      kind: 'stock.adjustment.v1',
      decode: (payload) => JSON.parse(payload) as StockAdjustment,
      upload: (operation) => {
        uploaded.push(operation.operationId);
        return Promise.resolve({ type: 'access_denied', code: 'revoked', reason: 'Workspace access was revoked.' });
      },
      accepted: () => {},
      rejected: () => {},
    });

    expect(result).toMatchObject({ type: 'access_denied', code: 'revoked', reason: 'Workspace access was revoked.' });
    expect(uploaded).toEqual([operationId(0)]);
    expect(fixture.store.pending().map((operation) => operation.operationId)).toEqual([operationId(0), operationId(1)]);
    expect(fixture.store.count('quarantined')).toBe(0);
  } finally {
    fixture.close();
  }
});

it('yields after the bounded drain budget without discarding remaining work', async () => {
  const fixture = stockFixture();
  try {
    for (let index = 0; index < 251; index += 1) {
      expect((await fixture.repository.record(itemId, 1, operationId(index))).ok).toBe(true);
    }
    let changeCount = 0;
    const runner = new OutboxSyncRunner(fixture.database, tenantId, new OutboxStore(fixture.database, tenantId), () => {
      changeCount += 1;
    });
    const result = await runner.drain({
      kind: 'stock.adjustment.v1',
      decode: (payload) => JSON.parse(payload) as StockAdjustment,
      upload: () => Promise.resolve({ type: 'accepted', receipt: undefined }),
      accepted: () => {},
      rejected: () => {},
    });

    expect(result).toEqual({ type: 'yielded' });
    expect(fixture.store.count('pending')).toBe(1);
    expect(changeCount).toBe(1);
  } finally {
    fixture.close();
  }
});
