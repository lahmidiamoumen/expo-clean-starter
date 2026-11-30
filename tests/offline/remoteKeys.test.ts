import { stockItems } from '../../src/modules/stock/data/local/CatalogItem.schema.generated';
import { createRemoteKeysStore } from '../../src/shared/data/paging/RemoteKeysStore';
import { stockFixture, tenantId } from '../support/stock';

it('persists a remote key with its downloaded rows in one SQLite transaction', () => {
  const fixture = stockFixture();
  try {
    const keys = createRemoteKeysStore(fixture.database);
    const streamKey = 'tenant-a:catalog:all';
    fixture.database.transaction((transaction) => {
      transaction.insert(stockItems).values({ tenantId, itemId: 'remote-1', name: 'Remote', active: true }).run();
      keys.writeInTransaction(transaction, streamKey, { cursor: 'name-remote-1', exhausted: false, updatedAt: 123 });
    });

    expect(keys.read(streamKey)).toEqual({ cursor: 'name-remote-1', exhausted: false, updatedAt: 123 });
    expect(fixture.native.prepare('SELECT item_id FROM stock_items WHERE item_id = ?').get('remote-1')).toBeTruthy();
  } finally {
    fixture.close();
  }
});

it('rolls back the row and remote key together when a page commit fails', () => {
  const fixture = stockFixture();
  try {
    const keys = createRemoteKeysStore(fixture.database);
    const streamKey = 'tenant-a:catalog:all';
    expect(() =>
      fixture.database.transaction((transaction) => {
        transaction.insert(stockItems).values({ tenantId, itemId: 'remote-2', name: 'Remote', active: true }).run();
        keys.writeInTransaction(transaction, streamKey, { cursor: 'name-remote-2', exhausted: false, updatedAt: 456 });
        throw new Error('page commit failed');
      }),
    ).toThrow('page commit failed');

    expect(keys.read(streamKey)).toBeUndefined();
    expect(fixture.native.prepare('SELECT item_id FROM stock_items WHERE item_id = ?').get('remote-2')).toBeUndefined();
  } finally {
    fixture.close();
  }
});
