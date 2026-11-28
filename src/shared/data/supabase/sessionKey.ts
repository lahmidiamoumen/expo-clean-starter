/** SecureStore keys accept alphanumeric characters, periods, hyphens and underscores. */
export function sessionKey(url: string) {
  const encodedUrl = encodeURIComponent(url);
  const scope = Array.from(encodedUrl, (character) => character.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  return 'sb-url-' + scope + '-auth-token';
}
