import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/shared/data/supabase/database';
import { SupabaseStockSource } from '../../src/modules/stock/data/remote/SupabaseStockSource';
import { remoteStockSourceContract } from '../invariants/contracts/remoteStockSource.contract';
import { evidenceReviewContract } from '../contracts/evidenceReview.contract';
const url = String(process.env.API_URL ?? ''),
  anon = String(process.env.ANON_KEY ?? ''),
  secret = String(process.env.SERVICE_ROLE_KEY ?? '');
if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname) || !anon || !secret)
  throw new Error('Local Supabase required.');
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient<Database>(url, secret, options);
const users: string[] = [],
  tenants: string[] = [];
async function fixture() {
  const tenantId = randomUUID(),
    itemId = randomUUID(),
    email = randomUUID() + '@example.org',
    password = randomUUID();
  const user = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (user.error) throw user.error;
  const actorId = user.data.user.id;
  users.push(actorId);
  tenants.push(tenantId);
  for (const result of [
    await admin.from('tenants').insert({ id: tenantId, name: 'Contract workspace' }),
    await admin.from('memberships').insert({ tenant_id: tenantId, user_id: actorId, role: 'owner' }),
    await admin.from('stock_items').insert({ tenant_id: tenantId, item_id: itemId, name: 'Catalog item' }),
  ])
    if (result.error) throw result.error;
  const client = createClient<Database>(url, anon, options);
  const login = await client.auth.signInWithPassword({ email, password });
  if (login.error) throw login.error;
  return {
    client,
    tenantId,
    actorId,
    itemId,
    source: new SupabaseStockSource(client, tenantId),
    operation: { tenantId, actorId, itemId, operationId: randomUUID(), delta: -2, recordedAt: Date.now() },
  };
}
afterAll(async () => {
  for (const id of tenants) {
    const decisions = await admin.from('stock_evidence_decisions').delete().eq('tenant_id', id);
    if (decisions.error) throw decisions.error;
    const result = await admin.from('tenants').delete().eq('id', id);
    if (result.error) throw result.error;
  }
  for (const id of users) {
    const result = await admin.auth.admin.deleteUser(id);
    if (result.error) throw result.error;
  }
});
remoteStockSourceContract('Supabase remote contract', fixture);
evidenceReviewContract('Supabase owner review contract', fixture);
it('rejects another tenant and rejects a revoked actor on replay', async () => {
  const a = await fixture(),
    b = await fixture();
  const other = new SupabaseStockSource(b.client, a.tenantId);
  expect(await other.push(a.operation)).toEqual({ ok: false, error: 'revoked' });
  expect((await a.source.push(a.operation)).ok).toBe(true);
  await admin.from('memberships').delete().eq('tenant_id', a.tenantId).eq('user_id', a.actorId);
  expect(await a.source.push(a.operation)).toEqual({ ok: false, error: 'revoked' });
});
it('serializes pull cursors by commit order across concurrent transactions', async () => {
  const { Client } = await import('pg');
  const connectionString = String(process.env.DB_URL ?? '');
  if (!['localhost', '127.0.0.1'].includes(new URL(connectionString).hostname))
    throw new Error('Local database required.');
  const f = await fixture();
  const first = new Client({ connectionString }),
    second = new Client({ connectionString });
  await first.connect();
  await second.connect();
  try {
    for (const client of [first, second]) {
      await client.query('begin');
      await client.query("select set_config('request.jwt.claim.sub',$1,true)", [f.actorId]);
    }
    await first.query('select record_stock_movement($1,$2,$3,$4,$5)', [
      f.tenantId,
      randomUUID(),
      f.itemId,
      1,
      Date.now(),
    ]);
    let completed = false;
    const later = second
      .query('select record_stock_movement($1,$2,$3,$4,$5)', [f.tenantId, randomUUID(), f.itemId, 1, Date.now()])
      .then((result) => {
        completed = true;
        return result;
      });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(completed).toBe(false);
    const before = await f.source.pull(0);
    expect(before.ok && before.value.changes.length).toBe(1);
    await first.query('rollback');
    await later;
    await second.query('commit');
    const page = await f.source.pull(before.ok ? before.value.cursor : 0);
    expect(page.ok && page.value.changes.length).toBe(1);
    expect(page.ok && page.value.cursor).toBe(2);
  } finally {
    await first.query('rollback');
    await second.query('rollback');
    await first.end();
    await second.end();
  }
});
