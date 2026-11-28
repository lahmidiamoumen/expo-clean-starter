import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/shared/data/supabase/database';
import { SupabaseStockSource } from '../../src/modules/stock/data/remote/SupabaseStockSource';
const tenant = '20000000-0000-4000-8000-000000000001';
const first = '30000000-0000-4000-8000-000000000001',
  second = '30000000-0000-4000-8000-000000000002';
const item = (itemId: string) => ({ itemId, name: 'Reference', active: true });
function remote(pages: unknown[]) {
  const fetch = jest
    .fn()
    .mockImplementation(() => Promise.resolve(new Response(JSON.stringify(pages.shift()), { status: 200 })));
  const client = createClient<Database>('https://example.org', 'key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch },
  });
  return { source: new SupabaseStockSource(client, tenant), fetch };
}
it('assembles ordered bounded pages at one revision', async () => {
  const f = remote([
    {
      cursor: 12,
      serverTime: 100,
      items: [item(first)],
      balances: [{ itemId: first, quantity: 2 }],
      nextItemId: first,
    },
    {
      cursor: 12,
      serverTime: 101,
      items: [item(second)],
      balances: [{ itemId: second, quantity: 3 }],
      nextItemId: null,
    },
  ]);
  expect(await f.source.snapshot()).toEqual({
    ok: true,
    value: {
      cursor: 12,
      serverTime: 101,
      items: [item(first), item(second)],
      balances: [
        { itemId: first, quantity: 2 },
        { itemId: second, quantity: 3 },
      ],
    },
  });
  expect(f.fetch).toHaveBeenCalledTimes(2);
});
it.each([
  { cursor: 13, serverTime: 100, items: [item(second)], balances: [{ itemId: second, quantity: 3 }], nextItemId: null },
  { cursor: 12, serverTime: 100, items: [item(first)], balances: [{ itemId: first, quantity: 3 }], nextItemId: first },
  { cursor: 12, serverTime: 100, items: [item(second)], balances: [], nextItemId: null },
])('rejects revision changes, repeated cursors and invalid balances', async (page) => {
  const f = remote([
    {
      cursor: 12,
      serverTime: 100,
      items: [item(first)],
      balances: [{ itemId: first, quantity: 0 }],
      nextItemId: first,
    },
    page,
  ]);
  expect(await f.source.snapshot()).toEqual({ ok: false, error: 'invalid-response' });
});
