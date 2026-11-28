import { stockAdjustmentPolicy } from '../../src/modules/stock/domain/StockAdjustmentPolicy';
import { recordStockAdjustment } from '../../src/modules/stock/application/use-cases/RecordStockAdjustment';
it.each([0, 0.5, 1000001, NaN])('rejects an invalid movement %s', (delta) => {
  expect(stockAdjustmentPolicy(delta, 0)).toEqual({ ok: false, error: 'invalid-adjustment' });
});
it('handles unknown and archived items, policy failure and durable write failure', async () => {
  const record = jest.fn().mockResolvedValue({ ok: false, error: 'storage-unavailable' });
  const port = {
    record,
    snapshot: jest.fn(),
    subscribe: jest.fn(),
    setPage: jest.fn(),
    item: jest.fn<ReturnType<import('../../src/modules/stock').StockRepository['item']>, [string]>(),
  };
  expect(await recordStockAdjustment(port, 'id', 1)).toEqual({ ok: false, error: 'unknown-item' });
  port.item.mockReturnValue({ active: false, onHand: 0 });
  expect((await recordStockAdjustment(port, 'id', 1)).ok).toBe(false);
  port.item.mockReturnValue({ active: true, onHand: 0 });
  expect(await recordStockAdjustment(port, 'id', 0)).toEqual({ ok: false, error: 'invalid-adjustment' });
  expect(record).not.toHaveBeenCalled();
  expect(await recordStockAdjustment(port, 'id', 1)).toEqual({ ok: false, error: 'storage-unavailable' });
});
it('warns about negative stock while accepting a recorded movement', () => {
  expect(stockAdjustmentPolicy(-2, 0)).toEqual({ ok: true, value: { warning: 'negative-stock' } });
  expect(stockAdjustmentPolicy(2, 0)).toEqual({ ok: true, value: { warning: null } });
});
it('delegates durable persistence to the repository port', async () => {
  const result = { ok: true as const, value: { warning: null } };
  const record = jest.fn().mockResolvedValue(result);
  expect(
    await recordStockAdjustment(
      {
        record,
        snapshot: jest.fn(),
        subscribe: jest.fn(),
        setPage: jest.fn(),
        item: () => ({ active: true, onHand: 0 }),
      },
      'item',
      1,
    ),
  ).toEqual(result);
  expect(record).toHaveBeenCalledWith('item', 1);
});
