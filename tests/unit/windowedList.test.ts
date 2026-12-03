import { createWindowedList } from '../../src/shared/data/paging/createWindowedList';

interface Item {
  readonly id: string;
  readonly name: string;
}

function makeSource(rows: readonly Item[], pageSize = 2) {
  let reads = 0;
  let attachCount = 0;
  let detachCount = 0;
  let invalidate = () => {};
  const source = createWindowedList<Item>({
    pageSize,
    getKey: (item) => item.id,
    queryWindow: (limit) => {
      reads += 1;
      return rows.slice(0, limit).map((item) => ({ ...item }));
    },
    subscribeTable: (listener) => {
      attachCount += 1;
      invalidate = listener;
      return () => {
        detachCount += 1;
        invalidate = () => {};
      };
    },
  });
  return {
    source,
    reads: () => reads,
    attachCount: () => attachCount,
    detachCount: () => detachCount,
    invalidate: () => invalidate(),
  };
}

it('reads the initial window at construction and keeps each list window independent', () => {
  const rows = Array.from({ length: 5 }, (_, index) => ({ id: String(index), name: 'Item ' + String(index) }));
  const first = makeSource(rows);
  const second = makeSource(rows);
  expect(first.reads()).toBe(1);
  expect(first.source.getSnapshot().items).toHaveLength(2);

  const stopFirst = first.source.subscribe(() => {});
  const stopSecond = second.source.subscribe(() => {});
  expect(first.source.getSnapshot().items).toHaveLength(2);
  first.source.loadMore();
  expect(first.source.getSnapshot().items).toHaveLength(4);
  expect(second.source.getSnapshot().items).toHaveLength(2);

  stopFirst();
  stopSecond();
});

it('captures an initial read failure and retries it after observation starts', () => {
  let shouldFail = true;
  const source = createWindowedList<Item>({
    pageSize: 2,
    getKey: (item) => item.id,
    queryWindow: () => {
      if (shouldFail) throw new Error('sqlite busy');
      return [];
    },
    subscribeTable: () => () => {},
  });
  expect(source.getSnapshot().error).toMatchObject({ kind: 'storage', retryable: true });

  const stop = source.subscribe(() => {});
  shouldFail = false;
  source.retry();
  expect(source.getSnapshot()).toMatchObject({ items: [], hasMore: false, error: null });
  stop();
});

it('reconciles writes made before first subscription and while detached', () => {
  let rows: Item[] = [{ id: 'one', name: 'One' }];
  let revision = 0;
  const source = createWindowedList<Item>({
    pageSize: 2,
    getKey: (item) => item.id,
    queryWindow: (limit) => rows.slice(0, limit).map((item) => ({ ...item })),
    getRevision: () => revision,
    subscribeTable: () => () => {},
  });
  rows = [...rows, { id: 'two', name: 'Two' }];
  revision += 1;
  const stop = source.subscribe(() => {});
  expect(source.getSnapshot().items.map((item) => item.id)).toEqual(['one', 'two']);
  stop();
  rows = [
    { id: 'one', name: 'One' },
    { id: 'two', name: 'Updated while detached' },
  ];
  revision += 1;
  source.subscribe(() => {})();
  expect(source.getSnapshot().items[1]?.name).toBe('Updated while detached');
});

it('keeps its snapshot and avoids notifying when fresh rows have the same keys and values', () => {
  const fixture = makeSource([
    { id: 'one', name: 'One' },
    { id: 'two', name: 'Two' },
    { id: 'three', name: 'Three' },
  ]);
  let notifications = 0;
  const stop = fixture.source.subscribe(() => {
    notifications += 1;
  });
  const snapshot = fixture.source.getSnapshot();
  const attachedNotifications = notifications;

  fixture.invalidate();

  expect(fixture.source.getSnapshot()).toBe(snapshot);
  expect(notifications).toBe(attachedNotifications);
  stop();
});

it('reuses unchanged rows when another row changes', () => {
  let rows: Item[] = [
    { id: 'one', name: 'One' },
    { id: 'two', name: 'Two' },
    { id: 'three', name: 'Three' },
  ];
  let invalidate = () => {};
  const source = createWindowedList<Item>({
    pageSize: 2,
    getKey: (item) => item.id,
    queryWindow: (limit) => rows.slice(0, limit).map((item) => ({ ...item })),
    subscribeTable: (listener) => {
      invalidate = listener;
      return () => {};
    },
  });
  const stop = source.subscribe(() => {});
  const before = source.getSnapshot();
  const first = rows[0];
  const third = rows[2];
  if (!first || !third) throw new Error('Expected three rows.');
  rows = [{ ...first }, { id: 'two', name: 'Renamed' }, third];

  invalidate();

  const after = source.getSnapshot();
  expect(after).not.toBe(before);
  expect(after.items[0]).toBe(before.items[0]);
  expect(after.items[1]?.name).toBe('Renamed');
  stop();
});

it('shares one table listener and stops querying at local exhaustion', () => {
  const fixture = makeSource([
    { id: 'one', name: 'One' },
    { id: 'two', name: 'Two' },
    { id: 'three', name: 'Three' },
  ]);
  const stopFirst = fixture.source.subscribe(() => {});
  const stopSecond = fixture.source.subscribe(() => {});
  expect(fixture.attachCount()).toBe(1);

  fixture.source.loadMore();
  expect(fixture.source.getSnapshot().items).toHaveLength(3);
  expect(fixture.source.getSnapshot().hasMore).toBe(false);
  const readsAtEnd = fixture.reads();
  fixture.source.loadMore();
  expect(fixture.reads()).toBe(readsAtEnd);

  stopFirst();
  expect(fixture.detachCount()).toBe(0);
  stopSecond();
  expect(fixture.detachCount()).toBe(1);
});

it('retains the last good rows when a local read fails and retries on demand', () => {
  let failNextRead = false;
  let invalidate = () => {};
  const source = createWindowedList<Item>({
    pageSize: 2,
    getKey: (item: Item) => item.id,
    queryWindow: (limit) => {
      if (failNextRead) {
        failNextRead = false;
        throw new Error('sqlite busy');
      }
      return [
        { id: 'one', name: 'One' },
        { id: 'two', name: 'Two' },
        { id: 'three', name: 'Three' },
      ].slice(0, limit);
    },
    subscribeTable: (listener) => {
      invalidate = listener;
      return () => {};
    },
  });
  const stop = source.subscribe(() => {});
  const previousItems = source.getSnapshot().items;
  failNextRead = true;
  invalidate();
  expect(source.getSnapshot()).toMatchObject({ items: previousItems, error: { kind: 'storage' } });
  source.retry();
  expect(source.getSnapshot()).toMatchObject({ items: previousItems, error: null });
  stop();
});

it.each([0, -1, 1.5])('rejects invalid page size %s at construction', (pageSize) => {
  expect(() =>
    createWindowedList<Item>({
      pageSize,
      getKey: (item: Item) => item.id,
      queryWindow: () => [],
      subscribeTable: () => () => {},
    }),
  ).toThrow(RangeError);
});
