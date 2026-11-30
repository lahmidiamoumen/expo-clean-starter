import { createPagedSqlitePager } from '../../src/shared/data/paging/createPagedSqlitePager';
import { PagedStreamCoordinator } from '../../src/shared/data/paging/PagedStreamCoordinator';
import { DeferredRemoteMediator } from '../fakes/DeferredRemoteMediator';

async function flushPromises() {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

it('keeps the snapshot reference when a table invalidation changes no visible data', () => {
  let invalidate = () => {};
  const pager = createPagedSqlitePager({
    pageSize: 2,
    queryWindow: () => [1, 2, 3],
    subscribeTable: (listener) => {
      invalidate = listener;
      return () => {};
    },
  });
  const stop = pager.subscribe(() => {});
  const snapshot = pager.getSnapshot();

  invalidate();

  expect(pager.getSnapshot()).toBe(snapshot);
  stop();
});

it('runs one remote refill when a local archive leaves the loaded list underfilled', async () => {
  let rows = [1, 2, 3];
  let invalidate = () => {};
  const coordinator = new PagedStreamCoordinator();
  const mediator = new DeferredRemoteMediator(() => {
    rows = [1, 2, 3];
    invalidate();
  });
  const pager = createPagedSqlitePager({
    pageSize: 2,
    queryWindow: (limit) => rows.slice(0, limit),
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
  const stop = pager.subscribe(() => {});
  expect(pager.getSnapshot().items).toEqual([1, 2]);

  rows = [1];
  invalidate();
  expect(mediator.calls).toBe(1);
  expect(pager.getSnapshot().mediator).toEqual({ status: 'loading' });

  mediator.resolve({ endOfPaginationReached: true, cursorProgressed: true });
  await flushPromises();
  expect(mediator.calls).toBe(1);
  expect(pager.getSnapshot()).toMatchObject({ items: [1, 2], mediator: { status: 'complete' } });
  stop();
});

it('starts initial hydration after an empty local read recovers from storage error', () => {
  let failRead = true;
  const coordinator = new PagedStreamCoordinator();
  const mediator = new DeferredRemoteMediator();
  const pager = createPagedSqlitePager({
    pageSize: 2,
    queryWindow: () => {
      if (failRead) throw new Error('sqlite busy');
      return [];
    },
    subscribeTable: () => () => {},
    remoteMediator: mediator,
    streamKey: 'tenant-a:catalog:all',
    streamCoordinator: coordinator,
  });
  const stop = pager.subscribe(() => {});

  expect(mediator.calls).toBe(0);
  expect(pager.getSnapshot().source.status).toBe('error');

  failRead = false;
  pager.retry();

  expect(mediator.calls).toBe(1);
  expect(pager.getSnapshot().mediator).toEqual({ status: 'loading' });
  stop();
});
