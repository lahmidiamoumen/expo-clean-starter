export function readFailure(code: string, status: number): 'session-expired' | 'access-denied' | 'unavailable' {
  if (status === 401 || ['PGRST301', 'PGRST302', 'PGRST303'].includes(code)) return 'session-expired';
  return code === '42501' || status === 403 ? 'access-denied' : 'unavailable';
}
