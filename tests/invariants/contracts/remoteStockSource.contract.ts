import type { RemoteStockSource } from '../../../src/modules/stock/data/remote/RemoteStockSource';
import type { StockAdjustment } from '../../../src/modules/stock/domain/StockAdjustment';
interface Fixture {
  source: RemoteStockSource;
  operation: StockAdjustment;
}
export function remoteStockSourceContract(name: string, open: () => Promise<Fixture>) {
  describe(name, () => {
    let f: Fixture;
    beforeEach(async () => {
      f = await open();
    });
    it('applies one operation once and rejects key reuse with different content', async () => {
      const first = await f.source.push(f.operation);
      expect(first.ok).toBe(true);
      expect(await f.source.push(f.operation)).toEqual(first);
      expect(await f.source.push({ ...f.operation, delta: f.operation.delta + 1 })).toEqual({
        ok: false,
        error: 'id-reused',
      });
      const snapshot = await f.source.snapshot();
      expect(snapshot.ok && snapshot.value.balances.find((b) => b.itemId === f.operation.itemId)?.quantity).toBe(
        f.operation.delta,
      );
    });
    it('resumes pull after the returned committed cursor', async () => {
      await f.source.push(f.operation);
      const page = await f.source.pull(0);
      expect(page.ok).toBe(true);
      if (!page.ok) throw new Error('Pull failed');
      expect(
        page.value.changes.some((c) => c.kind === 'movement' && c.movement.operationId === f.operation.operationId),
      ).toBe(true);
      const empty = await f.source.pull(page.value.cursor);
      expect(empty.ok && empty.value.changes).toEqual([]);
      expect(empty.ok && empty.value.cursor).toBe(page.value.cursor);
    });
  });
}
