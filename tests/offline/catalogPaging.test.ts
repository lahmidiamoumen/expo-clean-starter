import { stockFixture, tenantId } from '../support/stock';

it('expands one offline list and stops querying at the last row', () => {
  const f = stockFixture();
  try {
    const insert = f.native.prepare('INSERT INTO stock_items VALUES (?, ?, ?, 1)');
    for (let i = 0; i < 200; i++) insert.run(tenantId, String(i), String(i));
    const first = f.repository.observeCatalog('', { pageSize: 200 });
    const second = f.repository.observeCatalog('', { pageSize: 200 });
    const stopFirst = first.subscribe(() => {});
    const stopSecond = second.subscribe(() => {});
    const before = first.getSnapshot().items;
    first.loadMore();
    expect(first.getSnapshot().items).toHaveLength(201);
    expect(first.getSnapshot().items.slice(0, 200)).toEqual(before);
    expect(second.getSnapshot().items).toHaveLength(200);
    const read = jest.spyOn(f.store, 'rows');
    first.loadMore();
    expect(read).not.toHaveBeenCalled();
    expect(f.store.count('pending')).toBe(0);
    stopFirst();
    stopSecond();
  } finally {
    f.close();
  }
});

it('retains rows across storage failures and releases its single subscription', () => {
  const f = stockFixture();
  try {
    const source = f.repository.observeCatalog('');
    const watch = jest.spyOn(f.repository, 'subscribe');
    const first = source.subscribe(jest.fn());
    const second = source.subscribe(jest.fn());
    expect(watch).toHaveBeenCalledTimes(1);
    const items = source.getSnapshot().items;
    const read = jest.spyOn(f.store, 'rows');
    read.mockImplementationOnce(() => {
      throw new Error('read failed');
    });
    // Refresh the source through its subscribed change callback.
    watch.mock.calls[0]?.[0]();
    expect(source.getSnapshot()).toMatchObject({ items, source: { status: 'error', error: { kind: 'storage' } } });
    source.retry();
    expect(source.getSnapshot().source).toEqual({ status: 'idle' });
    first();
    second();
    read.mockClear();
    source.retry();
    source.loadMore();
    expect(read).not.toHaveBeenCalled();
  } finally {
    f.close();
  }
});
