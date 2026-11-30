import { stockFixture, tenantId } from '../support/stock';

it.each([1, 200])('reads a %i-row inventory page with four indexed queries', (size) => {
  const fixture = stockFixture();
  try {
    const insert = fixture.native.prepare('INSERT INTO stock_items VALUES (?, ?, ?, 1)');
    for (let i = 1; i < size; i++) insert.run(tenantId, String(i), String(i));
    const prepare = jest.spyOn(fixture.native, 'prepare');
    fixture.repository.setPage(0);
    const rows = fixture.repository.snapshot().items;
    const queries = prepare.mock.calls.map(([sql]) => sql);
    prepare.mockRestore();
    expect(rows).toHaveLength(size);
    expect(queries).toHaveLength(4);
    for (const sql of queries) {
      const parameters = Array<null>(sql.match(/\?/g)?.length ?? 0).fill(null);
      const plan = fixture.native.prepare('EXPLAIN QUERY PLAN ' + sql).all(...parameters);
      const steps = plan.map((row) => String(row.detail));
      expect(steps).toEqual(expect.arrayContaining([expect.stringMatching(/SEARCH .* USING .*INDEX/i)]));
      expect(steps.some((step) => /^SCAN /i.test(step))).toBe(false);
    }
  } finally {
    fixture.close();
  }
});

it('refreshes the catalog once when recording a movement', async () => {
  const fixture = stockFixture();
  try {
    const pages = jest.spyOn(fixture.store, 'rows');
    expect((await fixture.repository.record(fixture.itemId, 1)).ok).toBe(true);
    expect(pages).toHaveBeenCalledTimes(1);
  } finally {
    fixture.close();
  }
});

it('expands the local window while preserving already visible items', () => {
  const fixture = stockFixture();
  try {
    const insert = fixture.native.prepare('INSERT INTO stock_items VALUES (?, ?, ?, 1)');
    for (let index = 0; index < 500; index += 1) insert.run(tenantId, String(index), String(index));
    fixture.repository.setPage(0);
    const first = fixture.repository.snapshot().items;
    fixture.repository.loadMore();
    const expanded = fixture.repository.snapshot();
    expect(expanded.items).toHaveLength(400);
    expect(expanded.items.slice(0, 200)).toEqual(first);
    fixture.repository.loadMore();
    expect(fixture.repository.snapshot().items).toHaveLength(501);
    expect(fixture.repository.snapshot().hasMore).toBe(false);
    fixture.repository.loadMore();
    expect(fixture.repository.snapshot().items).toHaveLength(501);
  } finally {
    fixture.close();
  }
});
