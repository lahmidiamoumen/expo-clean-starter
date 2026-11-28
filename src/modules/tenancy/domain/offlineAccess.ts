const graceMs = 24 * 60 * 60 * 1000;
/** Advisory device policy. Server authorization always checks current membership. */
export function offlineAccess(verifiedAt: number, now: number): 'editable' | 'read-only' {
  return now >= verifiedAt && now - verifiedAt < graceMs ? 'editable' : 'read-only';
}
