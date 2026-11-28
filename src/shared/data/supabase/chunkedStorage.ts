import { z } from 'zod';
interface Storage {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}
const manifest = z.object({ generation: z.string().regex(/^[a-zA-Z0-9-]+$/), count: z.number().int().min(1).max(256) });
export function chunkedStorage(storage: Storage, id: () => string): Storage {
  const jobs = new Map<string, Promise<unknown>>();
  const read = async (key: string) => {
    const raw = await storage.getItem(key + '.chunks');
    return raw === null ? null : manifest.parse(JSON.parse(raw));
  };
  const chunkKey = (key: string, generation: string, i: number) => key + '.' + generation + '.' + String(i);
  async function clear(key: string, previous: z.infer<typeof manifest> | null) {
    if (previous)
      for (let i = 0; i < previous.count; i++) await storage.removeItem(chunkKey(key, previous.generation, i));
  }
  function serialized<T>(key: string, work: () => Promise<T>) {
    const job = (jobs.get(key) ?? Promise.resolve()).catch(() => {}).then(work);
    jobs.set(key, job);
    return job.finally(() => {
      if (jobs.get(key) === job) jobs.delete(key);
    });
  }
  return {
    getItem: (key) =>
      serialized(key, async () => {
        const current = await read(key);
        if (!current) return storage.getItem(key);
        const chunks = await Promise.all(
          Array.from({ length: current.count }, (_, i) => storage.getItem(chunkKey(key, current.generation, i))),
        );
        if (chunks.some((value) => value === null)) throw new Error('Incomplete secure storage value.');
        return chunks.join('');
      }),
    setItem: (key, value) =>
      serialized(key, async () => {
        const previous = await read(key),
          generation = id();
        // Whole Unicode code points keep each chunk below 2 KB after native UTF-8 encoding.
        const chunks = value.match(/.{1,500}/gsu) ?? [''],
          count = chunks.length;
        manifest.parse({ generation, count });
        try {
          for (const [i, chunk] of chunks.entries()) await storage.setItem(chunkKey(key, generation, i), chunk);
          await storage.setItem(key + '.chunks', JSON.stringify({ generation, count }));
        } catch (error) {
          await clear(key, { generation, count });
          throw error;
        }
        // The new manifest is committed. Cleanup failures must not report a failed write.
        try {
          await storage.removeItem(key);
          await clear(key, previous);
        } catch {
          // Stale chunks are unreachable after the manifest changes.
        }
      }),
    removeItem: (key) =>
      serialized(key, async () => {
        const previous = await read(key);
        await storage.removeItem(key + '.chunks');
        await storage.removeItem(key);
        await clear(key, previous);
      }),
  };
}
