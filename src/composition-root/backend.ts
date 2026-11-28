type BackendConfig =
  { mode: 'preview' } | { mode: 'supabase'; url: string; key: string } | { mode: 'configuration-error' };
export function backend(mode: string | undefined, development: boolean, url?: string, key?: string): BackendConfig {
  if (development && mode === 'preview') return { mode: 'preview' };
  if (mode === 'supabase' && url && key) {
    try {
      const endpoint = new URL(url);
      if (endpoint.protocol === 'https:' || (development && endpoint.protocol === 'http:')) {
        return { mode: 'supabase', url, key };
      }
    } catch {
      return { mode: 'configuration-error' };
    }
  }
  return { mode: 'configuration-error' };
}
