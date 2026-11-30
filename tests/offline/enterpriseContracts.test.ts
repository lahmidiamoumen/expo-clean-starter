import { stockFixture, itemId } from '../support/stock';
import { StockSyncEngine } from '../../src/modules/stock/data/sync/StockSyncEngine';
import { success } from '../../src/shared/domain/Result';
import { recordStockAdjustment } from '../../src/modules/stock/application/use-cases/RecordStockAdjustment';

it('applies pulled catalog data for a read-only member while blocking movement writes', async () => {
  const fixture = stockFixture();
  try {
    const secondItem = '30000000-0000-4000-8000-000000000002';
    const item = { itemId: secondItem, name: 'Second item', active: true };
    const source = Object.assign(fixture.source, {
      canWrite: () => Promise.resolve(success(false)),
      snapshot: () => Promise.resolve(success({ items: [item], balances: [], cursor: 2, serverTime: Date.now() })),
    });
    const engine = new StockSyncEngine(fixture.store, source);

    expect(await engine.synchronize()).toBe('idle');
    expect(fixture.store.metadata().cursor).toBe(2);
    expect(fixture.store.item(secondItem)?.name).toBe('Second item');
    expect(fixture.repository.snapshot().readOnly).toBe(true);
    expect((await fixture.repository.record(itemId, 1)).ok).toBe(false);
  } finally {
    fixture.close();
  }
});

it('blocks quarantine dismissal after the offline write window expires', async () => {
  let now = Date.now();
  const fixture = stockFixture(undefined, () => now);
  try {
    const operationId = '40000000-0000-4000-8000-000000000001';
    expect((await fixture.repository.record(itemId, 4, operationId)).ok).toBe(true);
    fixture.store.quarantine(operationId, 'invalid-operation');
    fixture.store.markEvidence(operationId, '40000000-0000-4000-8000-000000000002');
    now += 25 * 60 * 60 * 1000;

    expect(fixture.repository.snapshot().quarantinedOperations?.[0]?.canDismiss).toBe(false);
    expect(await fixture.repository.dismissQuarantined(operationId)).toEqual({ ok: false, error: 'read-only' });
  } finally {
    fixture.close();
  }
});

it('reports a conflicting reuse of an operation ID as a domain error', async () => {
  const fixture = stockFixture();
  try {
    const operationId = '40000000-0000-4000-8000-000000000001';
    expect(await recordStockAdjustment(fixture.repository, itemId, 1, operationId)).toEqual({
      ok: true,
      value: { warning: null },
    });
    expect(await recordStockAdjustment(fixture.repository, itemId, 2, operationId)).toEqual({
      ok: false,
      error: 'id-reused',
    });
    expect(fixture.repository.snapshot().items[0]?.pending).toBe(1);
  } finally {
    fixture.close();
  }
});
