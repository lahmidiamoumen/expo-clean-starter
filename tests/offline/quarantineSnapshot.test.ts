import { stockFixture, itemId } from '../support/stock';
import { StockSyncEngine } from '../../src/modules/stock/data/sync/StockSyncEngine';
import { failure } from '../../src/shared/domain/Result';

it.each(['undecided', 'approved', 'rejected'] as const)(
  'recovers an expired cursor with %s quarantine without dropping or double counting it',
  async (outcome) => {
    const f = stockFixture();
    try {
      await new StockSyncEngine(f.store, f.source).synchronize();
      await f.repository.record(itemId, 5);
      const operation = f.store.pending()[0];
      if (!operation) throw new Error('Expected operation');
      f.store.quarantine(operation.operationId, 'invalid-operation');
      const receipt = await f.source.submitEvidence(operation, 'invalid-operation');
      if (!receipt.ok) throw new Error('Expected evidence receipt');
      f.store.markEvidence(operation.operationId, receipt.value.evidenceId);
      if (outcome !== 'undecided') await f.source.decideEvidence(receipt.value.evidenceId, outcome);
      f.source.pull = () => Promise.resolve(failure('cursor-expired'));
      await new StockSyncEngine(f.store, f.source).synchronize();
      const state = f.repository.snapshot();
      expect(state.status).toBe('online');
      expect(f.repository.item(itemId)?.onHand).toBe(outcome === 'rejected' ? 0 : 5);
      expect(f.store.item(itemId)?.pending ?? 0).toBe(outcome === 'undecided' ? 5 : 0);
      expect(state.quarantined).toBe(outcome === 'undecided' ? 1 : 0);
      expect(f.store.metadata().cursor).toBeGreaterThanOrEqual(1);
    } finally {
      f.close();
    }
  },
);
