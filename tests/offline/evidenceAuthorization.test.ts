import { stockFixture, tenantId, actorId, itemId } from '../support/stock';
import { StockSyncEngine } from '../../src/modules/stock/data/sync/StockSyncEngine';
import { randomUUID } from 'node:crypto';
it('enforces owner review access and retains offline failure semantics in the fake adapter', async () => {
  const f = stockFixture();
  try {
    f.source.ownerAccess = false;
    expect(await f.source.listEvidence()).toEqual({ ok: false, error: 'access-denied' });
    expect(await f.source.getEvidence(itemId)).toEqual({ ok: false, error: 'access-denied' });
    expect(await f.source.decideEvidence(itemId, 'approved')).toEqual({ ok: false, error: 'access-denied' });
    f.source.ownerAccess = true;
    f.source.available = false;
    expect(await f.source.listEvidence()).toEqual({ ok: false, error: 'unavailable' });
    expect(await f.source.getEvidence(itemId)).toEqual({ ok: false, error: 'unavailable' });
    expect(await f.source.decideEvidence(itemId, 'approved')).toEqual({ ok: false, error: 'unavailable' });
    f.source.available = true;
    expect(await f.source.getEvidence(itemId)).toEqual({ ok: false, error: 'invalid-operation' });
    expect(await f.source.decideEvidence(itemId, 'approved')).toEqual({ ok: false, error: 'invalid-operation' });
    const operation = { operationId: randomUUID(), tenantId, actorId, itemId, delta: 1, recordedAt: 100 };
    await f.source.submitEvidence(operation, 'invalid-operation');
    expect(await f.source.submitEvidence(operation, 'id-reused')).toEqual({ ok: false, error: 'id-reused' });
  } finally {
    f.close();
  }
});
it('halts a corrupted reconciliation rather than retrying remote requests indefinitely', async () => {
  const f = stockFixture();
  try {
    await new StockSyncEngine(f.store, f.source).synchronize();
    const pull = jest.fn(() =>
      Promise.resolve({
        ok: true as const,
        value: {
          cursor: 2,
          serverTime: Date.now(),
          changes: [
            {
              kind: 'movement' as const,
              seq: 2,
              movement: {
                operationId: randomUUID(),
                tenantId: actorId,
                actorId,
                itemId,
                delta: 1,
                recordedAt: 100,
                seq: 2,
              },
            },
          ],
        },
      }),
    );
    f.source.pull = pull;
    const engine = new StockSyncEngine(f.store, f.source);
    await engine.synchronize();
    expect(f.repository.snapshot().status).toBe('integrity-error');
    expect(f.repository.snapshot().readOnly).toBe(true);
    await engine.synchronize();
    await new StockSyncEngine(f.store, f.source).synchronize();
    expect(pull).toHaveBeenCalledTimes(1);
  } finally {
    f.close();
  }
});
