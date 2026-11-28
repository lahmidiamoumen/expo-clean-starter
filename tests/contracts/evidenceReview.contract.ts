import type { EvidenceReviewRepository } from '../../src/modules/stock';
import type { RemoteStockSource } from '../../src/modules/stock/data/remote/RemoteStockSource';
import type { StockAdjustment } from '../../src/modules/stock/domain/StockAdjustment';
interface Fixture {
  source: RemoteStockSource & EvidenceReviewRepository;
  operation: StockAdjustment;
}
export function evidenceReviewContract(name: string, open: () => Promise<Fixture>) {
  describe(name, () => {
    it('lets an owner discover, inspect and reject evidence without a device-supplied evidence ID', async () => {
      const f = await open();
      const receipt = await f.source.submitEvidence(f.operation, 'invalid-operation');
      expect(receipt.ok).toBe(true);
      const page = await f.source.listEvidence();
      if (!page.ok) throw new Error('Expected owner review page');
      const row = page.value.evidence.find((entry) => entry.operationId === f.operation.operationId);
      if (!row) throw new Error('Owner could not discover evidence');
      expect((await f.source.getEvidence(row.evidenceId)).ok).toBe(true);
      expect(await f.source.decideEvidence(row.evidenceId, 'rejected')).toEqual({ ok: true, value: undefined });
      expect(await f.source.decideEvidence(row.evidenceId, 'rejected')).toEqual({ ok: true, value: undefined });
      expect(await f.source.decideEvidence(row.evidenceId, 'approved')).toEqual({
        ok: false,
        error: 'invalid-operation',
      });
      const final = await f.source.getEvidence(row.evidenceId);
      expect(final.ok && final.value.outcome).toBe('rejected');
      const empty = await f.source.listEvidence();
      expect(empty.ok && empty.value.evidence.some((entry) => entry.evidenceId === row.evidenceId)).toBe(false);
    });
    it('approves the original movement once through the production review port', async () => {
      const f = await open();
      const receipt = await f.source.submitEvidence(f.operation, 'invalid-operation');
      if (!receipt.ok) throw new Error('Expected evidence receipt');
      expect((await f.source.decideEvidence(receipt.value.evidenceId, 'approved')).ok).toBe(true);
      expect((await f.source.decideEvidence(receipt.value.evidenceId, 'approved')).ok).toBe(true);
      const snapshot = await f.source.snapshot();
      expect(snapshot.ok && snapshot.value.balances.find((row) => row.itemId === f.operation.itemId)?.quantity).toBe(
        f.operation.delta,
      );
    });
  });
}
