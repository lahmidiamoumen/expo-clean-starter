/** Explicitly matches the SDK's default and namespaces offline session recovery by backend. */
export function sessionKey(url: string) {
  return 'sb-' + (new URL(url).hostname.split('.')[0] ?? '') + '-auth-token';
}
