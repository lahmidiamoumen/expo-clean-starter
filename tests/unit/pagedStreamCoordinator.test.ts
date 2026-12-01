import { PagedStreamCoordinator } from '../../src/shared/data/paging/remote/PagedStreamCoordinator';
import { DeferredRemoteMediator } from '../fakes/DeferredRemoteMediator';

it('shares a stream request and aborts only after its last consumer releases it', async () => {
  const coordinator = new PagedStreamCoordinator();
  const mediator = new DeferredRemoteMediator();
  const first = coordinator.acquire('tenant-a:catalog:all', mediator);
  const second = coordinator.acquire('tenant-a:catalog:all', mediator);
  const firstRequest = first.load('append');
  const secondRequest = second.load('append');

  expect(mediator.calls).toBe(1);
  first.release();
  expect(mediator.signal?.aborted).toBe(false);
  second.release();
  expect(mediator.signal?.aborted).toBe(true);
  await expect(firstRequest).rejects.toMatchObject({ name: 'AbortError' });
  await expect(secondRequest).rejects.toMatchObject({ name: 'AbortError' });
});

it('runs refresh after cancelling an in-flight append on the shared stream', async () => {
  const coordinator = new PagedStreamCoordinator();
  const mediator = new DeferredRemoteMediator();
  const lease = coordinator.acquire('tenant-a:catalog:all', mediator);
  const append = lease.load('append');
  const refresh = lease.load('refresh');

  expect(mediator.calls).toBe(1);
  expect(mediator.signal?.aborted).toBe(true);
  await expect(append).rejects.toMatchObject({ name: 'AbortError' });
  await Promise.resolve();
  expect(mediator.calls).toBe(2);
  expect(mediator.loadTypes).toEqual(['append', 'refresh']);
  mediator.resolve({ endOfPaginationReached: false, cursorProgressed: true });
  await expect(refresh).resolves.toEqual({ endOfPaginationReached: false, cursorProgressed: true });
  lease.release();
});

it('does not start a queued refresh after the last stream consumer releases', async () => {
  const coordinator = new PagedStreamCoordinator();
  const mediator = new DeferredRemoteMediator();
  const lease = coordinator.acquire('tenant-a:catalog:all', mediator);
  const append = lease.load('append');
  const refresh = lease.load('refresh');

  lease.release();

  await expect(append).rejects.toMatchObject({ name: 'AbortError' });
  await expect(refresh).rejects.toMatchObject({ name: 'AbortError' });
  expect(mediator.calls).toBe(1);
});
