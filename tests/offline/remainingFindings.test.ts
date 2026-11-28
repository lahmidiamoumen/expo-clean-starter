import { stockFixture } from '../support/stock';
import { StockSyncEngine } from '../../src/modules/stock/data/sync/StockSyncEngine';
import { success } from '../../src/shared/domain/Result';

it('reports a committed movement as saved when a subscriber fails', async () => {
  const fixture = stockFixture();
  try {
    fixture.repository.subscribe(() => {
      throw new Error('screen failed');
    });
    expect((await fixture.repository.record(fixture.itemId, 1)).ok).toBe(true);
    expect(fixture.store.count('pending')).toBe(1);
  } finally {
    fixture.close();
  }
});

it('advances evidence uploads beyond the first 20 acknowledged rows', async () => {
  const fixture = stockFixture();
  try {
    for (let index = 0; index < 21; index++) expect((await fixture.repository.record(fixture.itemId, 1)).ok).toBe(true);
    fixture.store.blockActor(undefined, Date.now());
    const engine = new StockSyncEngine(fixture.store, fixture.source);
    await engine.synchronize();
    expect(fixture.store.reviewReport().filter((row) => row.evidenceId)).toHaveLength(20);
    await engine.synchronize();
    expect(fixture.store.reviewReport()).toHaveLength(0);
  } finally {
    fixture.close();
  }
});

it('blocks local writes when a successful read reveals a role downgrade', async () => {
  const fixture = stockFixture();
  try {
    const source = Object.assign(fixture.source, { canWrite: () => Promise.resolve(success(false)) });
    const engine = new StockSyncEngine(fixture.store, source);
    await engine.synchronize();
    expect(fixture.repository.snapshot().readOnly).toBe(true);
    expect((await fixture.repository.record(fixture.itemId, 1)).ok).toBe(false);
  } finally {
    fixture.close();
  }
});
