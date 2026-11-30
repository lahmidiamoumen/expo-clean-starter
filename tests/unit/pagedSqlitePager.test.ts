import { createPagedSqlitePager } from '../../src/shared/data/paging/createPagedSqlitePager';
import { PagedStreamCoordinator } from '../../src/shared/data/paging/PagedStreamCoordinator';
import { DeferredRemoteMediator } from '../fakes/DeferredRemoteMediator';

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function source(rows: readonly number[], pageSize = 2) {
  let reads = 0;
  let tableListener: (() => void) | undefined;
  let attached = 0;
  let detached = 0;
  const pager = createPagedSqlitePager({
    pageSize,
    queryWindow(limit) {
      reads += 1;
      return rows.slice(0, limit);
    },
    subscribeTable(listener) {
      attached += 1;
      tableListener = listener;
      return () => {
        detached += 1;
        tableListener = undefined;
      };
    },
  });
  return {
    pager,
    readCount: () => reads,
    attachCount: () => attached,
    detachCount: () => detached,
    refresh: () => tableListener?.(),
  };
}

it('defers database reads until subscription and expands only this pager window', () => {
  const rows = Array.from({ length: 5 }, (_, index) => index + 1);
  const first = source(rows);
  const second = source(rows);
  expect(first.readCount()).toBe(0);

  const stopFirst = first.pager.subscribe(() => {});
  const stopSecond = second.pager.subscribe(() => {});
  expect(first.pager.getSnapshot()).toMatchObject({ items: [1, 2], hasMoreLocal: true });

  first.pager.loadMore();
  expect(first.pager.getSnapshot().items).toEqual([1, 2, 3, 4]);
  expect(second.pager.getSnapshot().items).toEqual([1, 2]);

  stopFirst();
  stopSecond();
});

it('shares one table listener and stops querying at local exhaustion', () => {
  const fixture = source([1, 2, 3]);
  const stopFirst = fixture.pager.subscribe(() => {});
  const stopSecond = fixture.pager.subscribe(() => {});
  expect(fixture.attachCount()).toBe(1);

  fixture.pager.loadMore();
  expect(fixture.pager.getSnapshot()).toMatchObject({ items: [1, 2, 3], hasMoreLocal: false });
  const readsAtEnd = fixture.readCount();
  fixture.pager.loadMore();
  expect(fixture.readCount()).toBe(readsAtEnd);

  stopFirst();
  expect(fixture.detachCount()).toBe(0);
  stopSecond();
  expect(fixture.detachCount()).toBe(1);
});

it('keeps the last good rows when a local read fails and retries on demand', () => {
  let failNextRead = false;
  let invalidate: (() => void) | undefined;
  const pager = createPagedSqlitePager({
    pageSize: 2,
    queryWindow(limit) {
      if (failNextRead) {
        failNextRead = false;
        throw new Error('sqlite busy');
      }
      return [1, 2, 3].slice(0, limit);
    },
    subscribeTable(listener) {
      invalidate = listener;
      return () => {
        invalidate = undefined;
      };
    },
  });
  const stop = pager.subscribe(() => {});
  const previousItems = pager.getSnapshot().items;
  failNextRead = true;
  invalidate?.();
  expect(pager.getSnapshot()).toMatchObject({ items: previousItems, source: { status: 'error' } });
  pager.retry();
  expect(pager.getSnapshot()).toMatchObject({ items: [1, 2], source: { status: 'idle' } });
  stop();
});

it.each([0, -1, 1.5])('rejects invalid page size %s at construction', (pageSize) => {
  expect(() => createPagedSqlitePager({ pageSize, queryWindow: () => [], subscribeTable: () => () => {} })).toThrow(
    RangeError,
  );
});

it('hydrates only after subscription and keeps downloaded rows in the local snapshot', async () => {
  let rows: number[] = [];
  let reads = 0;
  let invalidate = () => {};
  const coordinator = new PagedStreamCoordinator();
  const mediator = new DeferredRemoteMediator(() => {
    rows = [1, 2, 3, 4];
    invalidate();
  });
  const pager = createPagedSqlitePager({
    pageSize: 2,
    queryWindow: (limit) => {
      reads += 1;
      return rows.slice(0, limit);
    },
    subscribeTable: (listener) => {
      invalidate = listener;
      return () => {
        invalidate = () => {};
      };
    },
    remoteMediator: mediator,
    streamKey: 'tenant-a:catalog:all',
    streamCoordinator: coordinator,
  });
  expect(mediator.calls).toBe(0);
  const stop = pager.subscribe(() => {});
  expect(mediator.calls).toBe(1);
  expect(pager.getSnapshot().mediator).toEqual({ status: 'loading' });
  mediator.resolve({ endOfPaginationReached: true, cursorProgressed: true });
  await flushPromises();
  expect(pager.getSnapshot()).toMatchObject({ items: [1, 2], hasMoreLocal: true, mediator: { status: 'complete' } });
  pager.loadMore();
  expect(pager.getSnapshot().items).toEqual([1, 2, 3, 4]);
  const readsAtEnd = reads;
  const remoteCallsAtEnd = mediator.calls;
  pager.loadMore();
  expect(reads).toBe(readsAtEnd);
  expect(mediator.calls).toBe(remoteCallsAtEnd);
  stop();
});

it('shares a stream request and aborts only after its last pager detaches', () => {
  const rows = [1, 2];
  const listeners = new Set<() => void>();
  const coordinator = new PagedStreamCoordinator();
  const mediator = new DeferredRemoteMediator();
  const makePager = () =>
    createPagedSqlitePager({
      pageSize: 2,
      queryWindow: (limit) => rows.slice(0, limit),
      subscribeTable: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      remoteMediator: mediator,
      streamKey: 'tenant-a:catalog:all',
      streamCoordinator: coordinator,
    });
  const first = makePager();
  const second = makePager();
  const stopFirst = first.subscribe(() => {});
  const stopSecond = second.subscribe(() => {});
  first.loadMore();
  second.loadMore();
  expect(mediator.calls).toBe(1);

  stopFirst();
  expect(mediator.signal?.aborted).toBe(false);
  stopSecond();
  expect(mediator.signal?.aborted).toBe(true);
  expect(listeners.size).toBe(0);
});

it('rejects a non-advancing remote cursor without retrying it', async () => {
  const coordinator = new PagedStreamCoordinator();
  const mediator = new DeferredRemoteMediator();
  const pager = createPagedSqlitePager({
    pageSize: 2,
    queryWindow: (limit) => [1, 2].slice(0, limit),
    subscribeTable: () => () => {},
    remoteMediator: mediator,
    streamKey: 'tenant-a:catalog:all',
    streamCoordinator: coordinator,
  });
  const stop = pager.subscribe(() => {});
  pager.loadMore();
  mediator.resolve({ endOfPaginationReached: false, cursorProgressed: false });
  await flushPromises();
  expect(pager.getSnapshot().mediator).toMatchObject({
    status: 'error',
    error: { kind: 'invalid_response', retryable: false },
  });
  pager.retry();
  expect(mediator.calls).toBe(1);
  stop();
});

it('retries transient mediator failures and skips streams already exhausted on disk', async () => {
  const coordinator = new PagedStreamCoordinator();
  const mediator = new DeferredRemoteMediator();
  const pager = createPagedSqlitePager({
    pageSize: 2,
    queryWindow: (limit) => [1, 2].slice(0, limit),
    subscribeTable: () => () => {},
    remoteMediator: mediator,
    streamKey: 'tenant-a:catalog:all',
    streamCoordinator: coordinator,
  });
  const stop = pager.subscribe(() => {});
  pager.loadMore();
  mediator.reject(new Error('offline'));
  await flushPromises();
  expect(pager.getSnapshot().mediator).toMatchObject({ status: 'error', error: { retryable: true } });

  pager.retry();
  expect(mediator.calls).toBe(2);
  mediator.resolve({ endOfPaginationReached: true, cursorProgressed: true });
  await flushPromises();
  stop();

  mediator.exhausted = true;
  const exhaustedPager = createPagedSqlitePager({
    pageSize: 2,
    queryWindow: () => [1],
    subscribeTable: () => () => {},
    remoteMediator: mediator,
    streamKey: 'tenant-a:catalog:all',
    streamCoordinator: coordinator,
  });
  const stopExhausted = exhaustedPager.subscribe(() => {});
  expect(exhaustedPager.getSnapshot().mediator).toEqual({ status: 'complete' });
  expect(mediator.calls).toBe(2);
  stopExhausted();
});
