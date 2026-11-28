import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/shared/data/supabase/database';
import { SupabaseAuthRepository } from '../../src/modules/auth/data/SupabaseAuthRepository';

const userId = '10000000-0000-4000-8000-000000000001';
it('restores the persisted identity through the real client when an expired JWT cannot refresh offline', async () => {
  jest.useFakeTimers();
  const originalError = console.error;
  const logging = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    const retry = args.some(
      (arg) =>
        arg instanceof Error && (arg.name === 'AuthRetryableFetchError' || arg.message === 'Network unavailable'),
    );
    if (!retry) originalError(...args);
  });
  try {
    const values = new Map([
      [
        'offline-session',
        JSON.stringify({
          access_token: 'expired-token',
          refresh_token: 'refresh-token',
          expires_at: Math.floor(Date.now() / 1000) - 7200,
          user: { id: userId },
        }),
      ],
    ]);
    const network = jest.fn(() => Promise.reject(new TypeError('Network unavailable')));
    const client = createClient<Database>('https://offline.example.org', 'public-key', {
      auth: {
        storageKey: 'offline-session',
        autoRefreshToken: false,
        persistSession: true,
        detectSessionInUrl: false,
        storage: {
          getItem: (key) => values.get(key) ?? null,
          setItem: (key, value) => {
            values.set(key, value);
          },
          removeItem: (key) => {
            values.delete(key);
          },
        },
      },
      global: { fetch: network },
    });
    const repository = new SupabaseAuthRepository(client, () => Promise.resolve(values.get('offline-session') ?? null));
    const identity = repository.session();
    await jest.runAllTimersAsync();
    expect(await identity).toEqual({ ok: true, value: { userId } });
    expect(network).toHaveBeenCalled();
    expect(values.has('offline-session')).toBe(true);
  } finally {
    logging.mockRestore();
    jest.useRealTimers();
  }
});
