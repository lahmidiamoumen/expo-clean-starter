import { readFailure } from '../../src/shared/data/supabase/readFailure';
it.each([
  ['42501', 403, 'access-denied'],
  ['PGRST301', 400, 'session-expired'],
  ['', 401, 'session-expired'],
  ['', 503, 'unavailable'],
])('maps %s/%s', (code, status, expected) => {
  expect(readFailure(code, status)).toBe(expected);
});
