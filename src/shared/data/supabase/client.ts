import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import type { Database } from './database';
import { boundedFetch } from './boundedFetch';
import { tokenStorage } from './tokenStorage';
import { sessionKey } from './sessionKey';

export function createBackend(url: string, key: string) {
  return createClient<Database>(url, key, {
    global: { fetch: boundedFetch },
    auth: {
      storage: tokenStorage,
      storageKey: sessionKey(url),
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
}
