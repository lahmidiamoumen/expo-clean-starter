import { randomUUID } from 'node:crypto';
import { AccessStateSignal } from '../../src/shared/domain/AccessState';
import { failure } from '../../src/shared/domain/Result';
import { OfflineFirstStockRepository } from '../../src/modules/stock/data/OfflineFirstStockRepository';
import { StockSyncEngine } from '../../src/modules/stock/data/sync/StockSyncEngine';
import { stockFixture, tenantId, actorId, itemId } from '../support/stock';

it('stops new local writes after access is revoked and keeps cached rows readable', async () => {
  const fixture = stockFixture();
  const accessState = new AccessStateSignal();
  const repository = new OfflineFirstStockRepository(
    fixture.store,
    { tenantId, userId: actorId, roles: ['owner'], permissions: [] },
    randomUUID,
    { accessState },
  );

  try {
    expect((await repository.record(itemId, 2)).ok).toBe(true);
    accessState.report({ status: 'revoked', reason: 'access-denied' });

    expect(repository.snapshot().readOnly).toBe(true);
    expect(repository.item(itemId)?.onHand).toBe(2);
    expect((await repository.record(itemId, 1)).ok).toBe(false);
    expect(fixture.store.count('pending')).toBe(1);
  } finally {
    repository.close();
    fixture.close();
  }
});

it('leaves access active on transport failure and reports a remote authorization denial', async () => {
  const fixture = stockFixture();
  const accessState = new AccessStateSignal();
  const repository = new OfflineFirstStockRepository(
    fixture.store,
    { tenantId, userId: actorId, roles: ['owner'], permissions: [] },
    randomUUID,
    { accessState },
  );
  const engine = new StockSyncEngine(fixture.store, fixture.source, undefined, { accessState });

  try {
    expect((await repository.record(itemId, 1)).ok).toBe(true);
    fixture.source.push = () => Promise.resolve(failure('unavailable'));
    expect(await engine.synchronize()).toBe('pending');
    expect(accessState.getSnapshot()).toEqual({ status: 'active' });

    fixture.source.push = () => Promise.resolve(failure('access-denied'));
    expect(await engine.synchronize()).toBe('access_revoked');
    expect(accessState.getSnapshot()).toEqual({ status: 'revoked', reason: 'access-denied' });
    expect(repository.snapshot().readOnly).toBe(true);
    expect(fixture.store.count('pending')).toBe(1);
  } finally {
    repository.close();
    fixture.close();
  }
});
