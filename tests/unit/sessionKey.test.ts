import { sessionKey } from '../../src/shared/data/supabase/sessionKey';

it('isolates sessions by the complete backend URL', () => {
  const first = sessionKey('http://localhost:54321');
  const second = sessionKey('http://localhost:54322');
  const staging = sessionKey('https://api.staging.example');
  const production = sessionKey('https://api.production.example');

  expect(first).not.toBe(second);
  expect(staging).not.toBe(production);
  expect(sessionKey('http://localhost:54321')).toBe(first);
  expect(first).toMatch(/^[\w.-]+$/);
});
