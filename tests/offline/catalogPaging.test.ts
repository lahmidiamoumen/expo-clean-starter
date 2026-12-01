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
    const listenersBefore = f.store.listeners.size;
    const first = source.subscribe(jest.fn());
    const second = source.subscribe(jest.fn());
    expect(f.store.listeners.size).toBe(listenersBefore + 1);
    const items = source.getSnapshot().items;
    const read = jest.spyOn(f.store, 'rows');
    read.mockImplementationOnce(() => {
      throw new Error('read failed');
    });
    f.store.changed();
    expect(source.getSnapshot()).toMatchObject({ items, error: { kind: 'storage' } });
    source.retry();
    expect(source.getSnapshot().error).toBeNull();
    first();
    second();
    read.mockClear();
    source.retry();
    source.loadMore();
    expect(read).not.toHaveBeenCalled();
    expect(f.store.listeners.size).toBe(listenersBefore);
  } finally {
    f.close();
  }
});

it('uses one catalog query per invalidation and does not publish an unchanged snapshot', () => {
  const f = stockFixture();
  try {
    const source = f.repository.observeCatalog('');
    let notifications = 0;
    const stop = source.subscribe(() => {
      notifications += 1;
    });
    const snapshot = source.getSnapshot();
    const attachedNotifications = notifications;
    const rows = jest.spyOn(f.store, 'rows');

    f.store.changed();

    expect(rows).toHaveBeenCalledTimes(1);
    expect(source.getSnapshot()).toBe(snapshot);
    expect(notifications).toBe(attachedNotifications);
    stop();
  } finally {
    f.close();
  }
});

it('keeps catalog rows and pagination state in the observable list, not repository state', () => {
  const f = stockFixture();
  try {
    const list = f.repository.observeCatalog('');
    const stop = list.subscribe(() => {});
    const repositoryState = f.repository.snapshot() as unknown as Record<string, unknown>;

    expect(repositoryState).not.toHaveProperty('items');
    expect(repositoryState).not.toHaveProperty('hasMore');
    expect(repositoryState).not.toHaveProperty('page');
    expect(list.getSnapshot()).toHaveProperty('items');
    expect(list.getSnapshot()).toHaveProperty('hasMore');
    stop();
  } finally {
    f.close();
  }
});
