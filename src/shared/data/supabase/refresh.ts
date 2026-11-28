import { AppState } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database';

export function watchRefresh(client: SupabaseClient<Database>): () => void {
  function change(state: string) {
    if (state === 'active') void client.auth.startAutoRefresh().catch(() => {});
    else void client.auth.stopAutoRefresh().catch(() => {});
  }
  change(AppState.currentState ?? 'active');
  const listener = AppState.addEventListener('change', change);
  return () => {
    listener.remove();
    void client.auth.stopAutoRefresh().catch(() => {});
  };
}
