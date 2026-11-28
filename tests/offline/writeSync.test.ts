import { randomUUID } from 'node:crypto';
import { stockFixture, tenantId, actorId, itemId } from '../support/stock';
import { OfflineFirstStockRepository } from '../../src/modules/stock/data/OfflineFirstStockRepository';
it('requests synchronization only after the movement and outbox commit', async () => {
  const f = stockFixture();
  const request = jest.fn(() => {
    expect(f.store.count('pending')).toBe(1);
  });
  const repository = new OfflineFirstStockRepository(
    f.store,
    { tenantId, userId: actorId, role: 'owner' },
    randomUUID,
    { requestSync: request },
  );
  try {
    expect((await repository.record(itemId, 1)).ok).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
    f.native.exec("CREATE TRIGGER fail_write BEFORE INSERT ON outbox BEGIN SELECT RAISE(ABORT,'disk failure'); END");
    expect((await repository.record(itemId, 1)).ok).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    repository.close();
    f.close();
  }
});
