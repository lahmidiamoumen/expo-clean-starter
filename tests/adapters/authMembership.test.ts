import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/shared/data/supabase/database';
import { SupabaseAuthRepository } from '../../src/modules/auth/data/SupabaseAuthRepository';
import { SupabaseMembershipRepository } from '../../src/modules/tenancy/data/SupabaseMembershipRepository';
function client(body: unknown, status = 200) {
  return createClient<Database>('https://example.org', 'key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: () => Promise.resolve(new Response(JSON.stringify(body), { status })) },
  });
}
it('maps valid identity and credentials failure', async () => {
  const c = client({
    access_token: 'token',
    refresh_token: 'refresh',
    expires_in: 3600,
    token_type: 'bearer',
    user: { id: 'user' },
  });
  const auth = new SupabaseAuthRepository(c);
  expect(await auth.signIn('user@example.org', 'secret')).toEqual({ ok: true, value: { userId: 'user' } });
  expect(await auth.session()).toEqual({ ok: true, value: { userId: 'user' } });
  await auth.signOut();
  expect(await auth.session()).toEqual({ ok: true, value: null });
  expect(
    await new SupabaseAuthRepository(client({ error: 'invalid_grant', error_description: 'Invalid' }, 400)).signIn(
      '',
      '',
    ),
  ).toEqual({ ok: false, error: 'invalid-credentials' });
});
it('maps memberships, expired sessions and malformed responses', async () => {
  const rows = [{ tenant_id: 'tenant', role: 'owner', tenants: { name: 'Workspace' } }];
  expect(await new SupabaseMembershipRepository(client(rows)).list()).toEqual({
    ok: true,
    value: [{ tenantId: 'tenant', role: 'owner', name: 'Workspace' }],
  });
  expect(await new SupabaseMembershipRepository(client({ code: 'PGRST301', message: 'Expired' }, 401)).list()).toEqual({
    ok: false,
    error: 'session-expired',
  });
  expect(await new SupabaseMembershipRepository(client({ code: 'XX000', message: 'Failed' }, 500)).list()).toEqual({
    ok: false,
    error: 'unavailable',
  });
  expect(await new SupabaseMembershipRepository(client(null)).list()).toEqual({ ok: false, error: 'unavailable' });
});
it('reports unexpected auth transport failures and maps service errors', async () => {
  const c = client(null);
  c.auth.signInWithPassword = () => Promise.reject(new Error('transport'));
  expect(await new SupabaseAuthRepository(c).signIn('', '')).toEqual({ ok: false, error: 'unavailable' });
  expect(await new SupabaseAuthRepository(client({ error: 'unavailable' }, 418)).signIn('', '')).toEqual({
    ok: false,
    error: 'unavailable',
  });
});
