import { stockFixture, tenantId } from '../support/stock';
import { OutboxStore } from '../../src/shared/data/sync/OutboxStore';

it.each([1, 200])('reads a %i-row inventory page with four indexed queries', (size) => {
  const fixture = stockFixture();
  try {
    const insert = fixture.native.prepare('INSERT INTO stock_items VALUES (?, ?, ?, 1)');
    for (let i = 1; i < size; i++) insert.run(tenantId, String(i), String(i));
    const prepare = jest.spyOn(fixture.native, 'prepare');
    const list = fixture.repository.observeCatalog('', { pageSize: size });
    const stop = list.subscribe(() => {});
    const rows = list.getSnapshot().items;
    const queries = prepare.mock.calls.map(([sql]) => sql);
    prepare.mockRestore();
    expect(rows).toHaveLength(size);
    expect(queries).toHaveLength(1);
    for (const sql of queries) {
      const parameters = Array<null>(sql.match(/\?/g)?.length ?? 0).fill(null);
      const plan = fixture.native.prepare('EXPLAIN QUERY PLAN ' + sql).all(...parameters);
      const steps = plan.map((row) => String(row.detail));
      expect(steps).toEqual(expect.arrayContaining([expect.stringMatching(/SEARCH .* USING .*INDEX/i)]));
      expect(steps.some((step) => /^SCAN /i.test(step))).toBe(false);
    }
    stop();
  } finally {
    fixture.close();
  }
});

it('refreshes the catalog once when recording a movement', async () => {
  const fixture = stockFixture();
  try {
    const list = fixture.repository.observeCatalog('');
    const stop = list.subscribe(() => {});
    const pages = jest.spyOn(fixture.store, 'rows');
    expect((await fixture.repository.record(fixture.itemId, 1)).ok).toBe(true);
    expect(pages).toHaveBeenCalledTimes(1);
    stop();
  } finally {
    fixture.close();
  }
});

it('uses the drain index for the tenant-scoped outbox query', async () => {
  const fixture = stockFixture();
  try {
    await fixture.repository.record(fixture.itemId, 1);
    const prepare = jest.spyOn(fixture.native, 'prepare');
    const outbox = new OutboxStore(fixture.store.db, tenantId);
    outbox.pending(
      'stock.adjustment.v1',
      (payload) => JSON.parse(payload) as { tenantId: string; operationId: string; actorId: string },
    );
    const sql = prepare.mock.calls.map(([statement]) => statement).find((statement) => /outbox/i.test(statement));
    prepare.mockRestore();

    if (!sql) throw new Error('Outbox query was not observed.');
    const parameters = Array<null>(sql.match(/\?/g)?.length ?? 0).fill(null);
    const plan = fixture.native.prepare('EXPLAIN QUERY PLAN ' + sql).all(...parameters);
    const details = plan.map((row) => String(row.detail));

    expect(details).toEqual(expect.arrayContaining([expect.stringMatching(/SEARCH .* USING .*outbox_drain/i)]));
    expect(details.some((detail) => /^SCAN /i.test(detail))).toBe(false);
  } finally {
    fixture.close();
  }
});

it('expands the local window while preserving already visible items', () => {
  const fixture = stockFixture();
  try {
    const insert = fixture.native.prepare('INSERT INTO stock_items VALUES (?, ?, ?, 1)');
    for (let index = 0; index < 500; index += 1) insert.run(tenantId, String(index), String(index));
    const source = fixture.repository.observeCatalog('', { pageSize: 200 });
    const stop = source.subscribe(() => {});
    const first = source.getSnapshot().items;
    source.loadMore();
    const expanded = source.getSnapshot();
    expect(expanded.items).toHaveLength(400);
    expect(expanded.items.slice(0, 200)).toEqual(first);
    source.loadMore();
    expect(source.getSnapshot().items).toHaveLength(501);
    expect(source.getSnapshot().hasMore).toBe(false);
    source.loadMore();
    expect(source.getSnapshot().items).toHaveLength(501);
    stop();
  } finally {
    fixture.close();
  }
});
