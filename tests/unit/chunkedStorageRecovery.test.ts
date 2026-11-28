import { chunkedStorage } from '../../src/shared/data/supabase/chunkedStorage';

it('preserves supplementary Unicode characters across native UTF-8 storage boundaries', async () => {
  const values = new Map<string, string>();
  const storage = chunkedStorage(
    {
      getItem: (key) => Promise.resolve(values.get(key) ?? null),
      setItem: (key, value) => {
        const bytes = new TextEncoder().encode(value);
        expect(bytes.length).toBeLessThan(2048);
        values.set(key, new TextDecoder().decode(bytes));
        return Promise.resolve();
      },
      removeItem: (key) => {
        values.delete(key);
        return Promise.resolve();
      },
    },
    () => 'generation',
  );
  const session = JSON.stringify({ name: 'a'.repeat(502) + '🔐', metadata: '🧑🏽‍💻'.repeat(1000) });
  await storage.setItem('session', session);
  expect(await storage.getItem('session')).toBe(session);
});

it('lets an in-flight session read finish before replacing and deleting its chunks', async () => {
  jest.useFakeTimers();
  try {
    const values = new Map<string, string>();
    let generation = 0;
    const storage = chunkedStorage(
      {
        getItem: async (key) => {
          if (key.startsWith('session.generation-1.')) await new Promise((resolve) => setTimeout(resolve, 10));
          return values.get(key) ?? null;
        },
        setItem: (key, value) => {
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
    await storage.setItem('session', 'original');
    const reading = storage.getItem('session').then(
      (value) => ({ value }),
      () => ({ error: 'incomplete' }),
    );
    const writing = storage.setItem('session', 'replacement');
    await jest.runAllTimersAsync();
    expect(await reading).toEqual({ value: 'original' });
    await writing;
    expect(await storage.getItem('session')).toBe('replacement');
  } finally {
    jest.useRealTimers();
  }
});
