import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/shared/data/supabase/database';
import { SupabaseAuthRepository } from '../../src/modules/auth/data/SupabaseAuthRepository';
import { AuthRetryableFetchError } from '@supabase/auth-js';

it('reports a local session invalidation error instead of treating sign-out as complete', async () => {
  const client = createClient<Database>('https://example.org', 'key', {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  jest
    .spyOn(client.auth, 'signOut')
    .mockResolvedValue({
      error: { message: 'local storage failed' } as Awaited<ReturnType<typeof client.auth.signOut>>['error'],
    });

  await expect(new SupabaseAuthRepository(client).signOut()).rejects.toThrow(
    'Unable to invalidate the local authentication session.',
  );
});

it('accepts offline server revocation only after confirming local session removal', async () => {
  const client = createClient<Database>('https://example.org', 'key', {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  jest.spyOn(client.auth, 'signOut').mockResolvedValue({ error: new AuthRetryableFetchError('offline', 0) });

  await expect(new SupabaseAuthRepository(client, () => Promise.resolve(null)).signOut()).resolves.toBeUndefined();
  await expect(new SupabaseAuthRepository(client, () => Promise.resolve('still-saved')).signOut()).rejects.toThrow(
    'Unable to invalidate the local authentication session.',
  );
});
