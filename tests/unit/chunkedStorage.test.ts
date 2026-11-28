import { chunkedStorage } from '../../src/shared/data/supabase/chunkedStorage';
it('roundtrips large Unicode sessions and preserves the old value on a failed write', async () => {
  const values = new Map<string, string>();
  let generation = 0,
    fail = false;
  const storage = chunkedStorage(
    {
      getItem: (key) => Promise.resolve(values.get(key) ?? null),
      setItem: (key, value) => {
        if (fail && key.endsWith('.1')) return Promise.reject(new Error('Storage failed'));
        expect(new TextEncoder().encode(value).length).toBeLessThan(2048);
        values.set(key, value);
        return Promise.resolve();
      },
      removeItem: (key) => {
        values.delete(key);
        return Promise.resolve();
      },
    },
    () => 'generation-' + String(++generation),
  );
  values.set('session', 'legacy');
  expect(await storage.getItem('session')).toBe('legacy');
  const payload = '🔐é'.repeat(4000);
  await storage.setItem('session', payload);
  expect(await storage.getItem('session')).toBe(payload);
  fail = true;
  await expect(storage.setItem('session', 'x'.repeat(5000))).rejects.toThrow('Storage failed');
  expect(await storage.getItem('session')).toBe(payload);
  fail = false;
  await Promise.all([storage.setItem('session', 'one'), storage.setItem('session', 'two')]);
  expect(await storage.getItem('session')).toBe('two');
  await storage.removeItem('session');
  expect(await storage.getItem('session')).toBeNull();
  expect(values.size).toBe(0);
});
