import { backend } from '../../src/composition-root/backend';
it.each([undefined, '', 'preview', 'typo', 'supabase'])('closes a misconfigured release (%s)', (mode) => {
  expect(backend(mode, false).mode).toBe('configuration-error');
});
it('requires explicit development preview and validates the endpoint', () => {
  expect(backend(undefined, true).mode).toBe('configuration-error');
  expect(backend('preview', true).mode).toBe('preview');
  expect(backend('supabase', false, 'http://localhost', 'anon').mode).toBe('configuration-error');
  expect(backend('supabase', false, 'https://example.org', 'anon').mode).toBe('supabase');
  expect(backend('supabase', true, 'http://localhost', 'anon').mode).toBe('supabase');
  expect(backend('supabase', true, 'invalid', 'anon').mode).toBe('configuration-error');
});
