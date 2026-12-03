import { isAuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { AuthRepository } from '..';
import type { Database } from '../../../shared/data/supabase/database';
import { failure, success } from '../../../shared/domain/Result';
import { reportError } from '../../../shared/data/reportError';

const persistedSession = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_at: z.number().int().nonnegative(),
  user: z.object({ id: z.guid() }),
});
export class SupabaseAuthRepository implements AuthRepository {
  constructor(
    private readonly client: SupabaseClient<Database>,
    private readonly readStoredSession: () => Promise<string | null> = () => Promise.resolve(null),
  ) {}
  async signIn(email: string, password: string) {
    try {
      const { data, error } = await this.client.auth.signInWithPassword({ email, password });
      if (error) return failure(error.status === 400 || error.status === 401 ? 'invalid-credentials' : 'unavailable');
      return success({ userId: data.user.id });
    } catch {
      reportError('auth', 'sign-in-failed');
      return failure('unavailable');
    }
  }
  async session() {
    try {
      const { data, error } = await this.client.auth.getSession();
      if (error) {
        if (!isAuthRetryableFetchError(error)) return failure('unavailable');
        const raw = await this.readStoredSession();
        const saved = persistedSession.safeParse(raw === null ? null : JSON.parse(raw));
        return saved.success ? success({ userId: saved.data.user.id }) : failure('unavailable');
      }
      return success(data.session ? { userId: data.session.user.id } : null);
    } catch {
      reportError('auth', 'session-restore-failed');
      return failure('unavailable');
    }
  }
  async signOut() {
    // Local invalidation allows account switching even when the server cannot be reached.
    const { error } = await this.client.auth.signOut({ scope: 'local' });
    if (error) {
      if (isAuthRetryableFetchError(error) && (await this.readStoredSession()) === null) return;
      reportError('auth', 'sign-out-failed');
      throw new Error('Unable to invalidate the local authentication session.');
    }
  }
}
