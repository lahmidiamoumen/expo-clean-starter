/** @jest-environment node */
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/shared/data/supabase/database';
import { SupabaseStockSource } from '../../src/modules/stock/data/remote/SupabaseStockSource';
const tenantId = '20000000-0000-4000-8000-000000000001';
function source(body: unknown, status = 200) {
  return new SupabaseStockSource(
    createClient<Database>('https://example.org', 'key', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: () => Promise.resolve(new Response(JSON.stringify(body), { status })) },
    }),
    tenantId,
  );
}
it('validates remote payloads and cursor order', async () => {
  expect(await source({ cursor: 0, changes: [], serverTime: 100 }).pull(0)).toEqual({
    ok: true,
    value: { cursor: 0, changes: [], serverTime: 100 },
  });
  expect(await source({ cursor: 0, changes: [], serverTime: 100 }).pull(2)).toEqual({
    ok: false,
    error: 'invalid-response',
  });
  expect(await source({ wrong: true }).snapshot()).toEqual({ ok: false, error: 'invalid-response' });
});
it.each([
  ['42501', 'revoked', 'revoked'],
  ['22023', 'id-reused', 'id-reused'],
  ['PGRST301', 'expired', 'session-expired'],
])('maps %s', async (code, message, error) => {
  expect(await source({ code, message }, 400).snapshot()).toEqual({ ok: false, error });
});
it('does not confuse a deployment permission error with actor revocation', async () => {
  expect(await source({ code: '42501', message: 'permission denied for function pull_stock' }, 403).snapshot()).toEqual(
    { ok: false, error: 'unavailable' },
  );
});

const operation = {
  operationId: '40000000-0000-4000-8000-000000000001',
  tenantId,
  actorId: '10000000-0000-4000-8000-000000000001',
  itemId: '30000000-0000-4000-8000-000000000001',
  delta: -2,
  recordedAt: 100,
};
it('checks acknowledgements against the exact operation sent', async () => {
  const receipt = { ...operation, seq: 2, serverTime: 101 };
  expect(await source(receipt).push(operation)).toEqual({ ok: true, value: receipt });
  expect(await source({ ...receipt, delta: 7 }).push(operation)).toEqual({ ok: false, error: 'invalid-response' });
  expect(await source(receipt).push({ ...operation, tenantId: 'other' })).toEqual({
    ok: false,
    error: 'invalid-operation',
  });
  expect(await source(receipt).push({ ...operation, delta: 0 })).toEqual({ ok: false, error: 'invalid-operation' });
});
it('maps service and validation failures without losing the local operation', async () => {
  expect(await source({ code: 'XX000', message: 'Retry' }, 503).push(operation)).toEqual({
    ok: false,
    error: 'unavailable',
  });
  expect(await source({ code: '22023', message: 'Invalid' }, 400).push(operation)).toEqual({
    ok: false,
    error: 'invalid-operation',
  });
});
it('rejects a cursor that advances without a returned change', async () => {
  expect(await source({ cursor: 10, changes: [], serverTime: 100 }).pull(0)).toEqual({
    ok: false,
    error: 'invalid-response',
  });
});
it.each([
  { cursor: 2, serverTime: 100, changes: [{ kind: 'movement', seq: 2, movement: { ...operation, seq: 1 } }] },
  {
    cursor: 2,
    serverTime: 100,
    changes: [
      { kind: 'catalog', seq: 2, item: { itemId: operation.itemId, name: 'A', active: true } },
      { kind: 'catalog', seq: 2, item: { itemId: operation.itemId, name: 'B', active: true } },
    ],
  },
  {
    cursor: 1,
    serverTime: 100,
    changes: [{ kind: 'catalog', seq: 2, item: { itemId: operation.itemId, name: 'A', active: true } }],
  },
])('rejects malformed ordered change pages', async (page) => {
  expect(await source(page).pull(0)).toEqual({ ok: false, error: 'invalid-response' });
});
it('submits rejected evidence without allowing the client to choose an actor', async () => {
  expect(
    await source({ evidenceId: operation.operationId, serverTime: 200 }).submitEvidence(operation, 'revoked'),
  ).toEqual({ ok: true, value: { evidenceId: operation.operationId, serverTime: 200 } });
});
it('rejects malformed evidence receipts', async () => {
  expect(await source({ evidenceId: 'not-a-uuid', serverTime: -1 }).submitEvidence(operation, 'revoked')).toEqual({
    ok: false,
    error: 'invalid-response',
  });
});
