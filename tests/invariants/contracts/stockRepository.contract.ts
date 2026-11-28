import type { StockRepository } from '../../../src/modules/stock';
interface Fixture {
  repository: StockRepository;
  itemId: string;
  failOutbox(): void;
  countMovements(): number;
  countOutbox(): number;
  close(): void;
}
export function stockRepositoryContract(open: () => Fixture) {
  describe('OfflineFirstStockRepository contract', () => {
    let f: Fixture;
    beforeEach(() => {
      f = open();
    });
    afterEach(() => {
      f.close();
    });
    it('commits the movement and outbox before reporting success', async () => {
      expect((await f.repository.record(f.itemId, -2)).ok).toBe(true);
      expect(f.countMovements()).toBe(1);
      expect(f.countOutbox()).toBe(1);
      expect(f.repository.snapshot().items[0]?.onHand).toBe(-2);
      expect(f.repository.snapshot().items[0]?.discrepancy).toBe(true);
    });
    it('rolls back both records when the outbox write fails', async () => {
      f.failOutbox();
      expect(await f.repository.record(f.itemId, 1)).toEqual({ ok: false, error: 'storage-unavailable' });
      expect(f.countMovements()).toBe(0);
      expect(f.countOutbox()).toBe(0);
      expect(f.repository.snapshot().items[0]?.onHand).toBe(0);
    });
    it('rejects malformed input without writing', async () => {
      expect(await f.repository.record(f.itemId, 0)).toEqual({ ok: false, error: 'invalid-adjustment' });
      expect(f.countOutbox()).toBe(0);
    });
    it('notifies observers only after local state has committed', async () => {
      const snapshots: number[] = [];
      const stop = f.repository.subscribe(() => {
        snapshots.push(f.repository.snapshot().pending);
      });
      await f.repository.record(f.itemId, 1);
      stop();
      await f.repository.record(f.itemId, 1);
      expect(snapshots).toEqual([1]);
    });
  });
}
