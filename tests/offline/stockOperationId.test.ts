import { itemId, stockFixture, tenantId } from '../support/stock';
import { StockSyncEngine } from '../../src/modules/stock/data/sync/StockSyncEngine';

it('drains more than one outbox batch on a single sync', async () => {
  const fixture = stockFixture();
  try {
    for (let index = 0; index < 51; index += 1) {
      const operationId = `50000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
      expect((await fixture.repository.record(itemId, 1, operationId)).ok).toBe(true);
    }
    const engine = new StockSyncEngine(fixture.store, fixture.source);
    expect(await engine.synchronize()).toBe('idle');
    expect(fixture.repository.snapshot().pending).toBe(0);
  } finally {
    fixture.close();
  }
});

it('deduplicates a repeated tenant-scoped operation ID without double-counting stock', async () => {
  const fixture = stockFixture();
  try {
    const operationId = '40000000-0000-4000-8000-000000000001';
    expect((await fixture.repository.record(itemId, 1, operationId)).ok).toBe(true);
    expect((await fixture.repository.record(itemId, 1, operationId)).ok).toBe(true);

    const movements = fixture.native
      .prepare('SELECT count(*) AS count FROM stock_movements WHERE tenant_id = ? AND operation_id = ?')
      .get(tenantId, operationId) as { count: number };
    const balance = fixture.native
      .prepare('SELECT pending FROM stock_balances WHERE tenant_id = ? AND item_id = ?')
      .get(tenantId, itemId) as { pending: number };
    expect(movements.count).toBe(1);
    expect(balance.pending).toBe(1);
  } finally {
    fixture.close();
  }
});
