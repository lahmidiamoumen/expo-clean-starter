import { adjustmentSchema } from '../../src/modules/stock/data/local/stock.mapper';
import { pageSchema, snapshotPageSchema } from '../../src/modules/stock/data/remote/validation';

// PostgreSQL UUIDs and previously persisted operations need not have RFC variant bits.
const id = '10000000-0000-0000-0000-000000000001';
it('preserves the existing PostgreSQL UUID contract when validating saved and remote data', () => {
  const movement = { operationId: id, tenantId: id, actorId: id, itemId: id, delta: -1, recordedAt: 0, seq: 1 };
  expect(adjustmentSchema.safeParse(movement).success).toBe(true);
  expect(
    pageSchema.safeParse({ changes: [{ kind: 'movement', seq: 1, movement }], cursor: 1, serverTime: 0 }).success,
  ).toBe(true);
  expect(
    snapshotPageSchema.safeParse({
      cursor: 1,
      serverTime: 0,
      nextItemId: null,
      items: [{ itemId: id, name: 'Item', active: true }],
      balances: [{ itemId: id, quantity: -1 }],
    }).success,
  ).toBe(true);
  expect(adjustmentSchema.safeParse({ ...movement, operationId: 'invalid' }).success).toBe(false);
});
