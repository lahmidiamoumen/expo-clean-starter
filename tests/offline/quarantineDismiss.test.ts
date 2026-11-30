import { itemId } from '../support/stock';
import { stockFixture } from '../support/stock';
import { applySnapshot } from '../../src/modules/stock/data/local/reconcile';

it('keeps quarantined work until server evidence is acknowledged, then allows local dismissal', async () => {
  const f = stockFixture();
  try {
    expect((await f.repository.record(itemId, 4)).ok).toBe(true);
    const operation = f.store.pending()[0];
    if (!operation) throw new Error('Expected pending movement');
    f.store.quarantine(operation.operationId, 'invalid-operation');

    expect(await f.repository.dismissQuarantined(operation.operationId)).toEqual({
      ok: false,
      error: 'evidence-pending',
    });
    const receipt = await f.source.submitEvidence(operation, 'invalid-operation');
    if (!receipt.ok) throw new Error('Expected server evidence receipt');
    f.store.markEvidence(operation.operationId, receipt.value.evidenceId);

    expect(await f.repository.dismissQuarantined(operation.operationId)).toEqual({ ok: true, value: undefined });
    expect(f.store.count('quarantined')).toBe(0);
    expect(f.repository.snapshot().items[0]?.pending).toBe(0);
    expect((await f.source.getEvidence(operation.operationId)).ok).toBe(true);

    const snapshot = await f.source.snapshot();
    if (!snapshot.ok) throw new Error('Expected a server snapshot');
    applySnapshot(f.database, f.store.tenantId, snapshot.value);
    expect(f.store.metadata().cursor).toBe(snapshot.value.cursor);
    expect(f.store.count('quarantined')).toBe(0);
    expect((await f.source.getEvidence(operation.operationId)).ok).toBe(true);

    expect((await f.repository.record(itemId, 4)).ok).toBe(true);
    expect(f.store.pending()[0]?.operationId).not.toBe(operation.operationId);
    expect(f.repository.snapshot().items[0]?.pending).toBe(4);
  } finally {
    f.close();
  }
});
