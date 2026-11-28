import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/shared/data/supabase/database';
import { SupabaseStockSource } from '../../src/modules/stock/data/remote/SupabaseStockSource';
const tenantId = '20000000-0000-4000-8000-000000000001',
  evidenceId = '50000000-0000-4000-8000-000000000001';
const operation = {
  tenantId,
  operationId: '40000000-0000-4000-8000-000000000001',
  actorId: '10000000-0000-4000-8000-000000000001',
  itemId: '30000000-0000-4000-8000-000000000001',
  delta: -1,
  recordedAt: 100,
};
const evidence = {
  ...operation,
  evidenceId,
  reason: 'invalid-operation',
  submittedAt: '2026-11-28T00:00:00Z',
  outcome: null,
  reviewerId: null,
  decidedAt: null,
};
function fixture(body: unknown, status = 200) {
  const requests: unknown[] = [];
  const fetch: typeof globalThis.fetch = (_input, init) => {
    requests.push(typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null);
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  const client = createClient<Database>('https://example.org', 'key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch },
  });
  return { source: new SupabaseStockSource(client, tenantId), requests };
}
it('lists, inspects and decides evidence using only server-owned IDs and final outcomes', async () => {
  const page = fixture({ evidence: [evidence], nextEvidenceId: null, serverTime: 100 });
  expect((await page.source.listEvidence()).ok).toBe(true);
  expect((await fixture(evidence).source.getEvidence(evidenceId)).ok).toBe(true);
  const decision = fixture({ evidenceId, outcome: 'rejected', serverTime: 100 });
  expect(await decision.source.decideEvidence(evidenceId, 'rejected')).toEqual({ ok: true, value: undefined });
  expect(decision.requests).toEqual([{ p_evidence: evidenceId, p_outcome: 'rejected' }]);
});
it('rejects cross-tenant, misidentified and malformed review responses and distinguishes owner denial', async () => {
  expect(await fixture({ code: '42501', message: 'owner review denied' }, 403).source.listEvidence()).toEqual({
    ok: false,
    error: 'access-denied',
  });
  expect(
    await fixture({
      evidence: [{ ...evidence, tenantId: evidenceId }],
      nextEvidenceId: null,
      serverTime: 100,
    }).source.listEvidence(),
  ).toEqual({ ok: false, error: 'invalid-response' });
  expect(
    await fixture({ evidence: [evidence], nextEvidenceId: operation.itemId, serverTime: 100 }).source.listEvidence(),
  ).toEqual({ ok: false, error: 'invalid-response' });
  expect(await fixture({ ...evidence, evidenceId: operation.itemId }).source.getEvidence(evidenceId)).toEqual({
    ok: false,
    error: 'invalid-response',
  });
  expect(
    await fixture({ evidenceId, outcome: 'approved', serverTime: 100 }).source.decideEvidence(evidenceId, 'rejected'),
  ).toEqual({ ok: false, error: 'invalid-response' });
  expect(
    await fixture({ code: '22023', message: 'evidence already decided' }, 400).source.decideEvidence(
      evidenceId,
      'approved',
    ),
  ).toEqual({ ok: false, error: 'invalid-operation' });
});
it('advances across unknown kinds while still rejecting malformed known changes', async () => {
  const unknown = fixture({
    changes: [{ kind: 'future_catalog_annotation', seq: 1, value: 'future' }],
    cursor: 1,
    serverTime: 100,
  });
  expect(await unknown.source.pull(0)).toEqual({
    ok: true,
    value: { changes: [{ kind: 'unknown', seq: 1 }], cursor: 1, serverTime: 100 },
  });
  expect(await fixture({ changes: [{ kind: 'movement', seq: 1 }], cursor: 1, serverTime: 100 }).source.pull(0)).toEqual(
    { ok: false, error: 'invalid-response' },
  );
});
