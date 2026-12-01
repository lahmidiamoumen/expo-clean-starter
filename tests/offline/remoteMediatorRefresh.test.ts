import { eq } from 'drizzle-orm';
import { stockItems } from '../../src/modules/stock/data/local/CatalogItem.schema.generated';
import { createRemoteKeysStore } from '../../src/shared/data/paging/remote/RemoteKeysStore';
import { createTransactionalRemoteMediator } from '../../src/shared/data/paging/remote/createTransactionalRemoteMediator';
import { stockFixture, tenantId } from '../support/stock';

it('refreshes an expired exhausted stream and records the refresh time', async () => {
  const fixture = stockFixture();
  try {
    const remoteKeys = createRemoteKeysStore(fixture.database);
    const streamKey = tenantId + ':catalog:all';
    fixture.database.transaction((transaction) => {
      transaction.insert(stockItems).values({ tenantId, itemId: 'stale-item', name: 'Stale', active: true }).run();
      remoteKeys.writeInTransaction(transaction, streamKey, { cursor: 'old-cursor', exhausted: true, updatedAt: 100 });
    });
    let fetchedCursor: string | null | undefined;
    const mediator = createTransactionalRemoteMediator<{
      tenantId: string;
      itemId: string;
      name: string;
      active: boolean;
    }>(
      { database: fixture.database, remoteKeys, now: () => 200 },
      {
        tenantId,
        streamKey,
        cacheMaxAgeMs: 50,
        clearRowsInTransaction(transaction) {
          transaction.delete(stockItems).where(eq(stockItems.tenantId, tenantId)).run();
        },
        fetchPage(cursor) {
          fetchedCursor = cursor;
          return Promise.resolve({
            items: [{ tenantId, itemId: 'fresh-item', name: 'Fresh', active: true }],
            nextCursor: 'fresh-cursor',
            endOfPaginationReached: false,
          });
        },
        upsertRows(transaction, items) {
          for (const item of items) transaction.insert(stockItems).values(item).run();
        },
      },
    );

    expect(mediator.initialize()).toBe('refresh');
    expect(await mediator.load('refresh', new AbortController().signal)).toEqual({
      endOfPaginationReached: false,
      cursorProgressed: true,
    });
    expect(fetchedCursor).toBeNull();
    expect(mediator.initialize()).toBe('skip');
    expect(remoteKeys.read(streamKey)).toEqual({ cursor: 'fresh-cursor', exhausted: false, updatedAt: 200 });
    expect(
      fixture.native.prepare('SELECT item_id FROM stock_items WHERE item_id = ?').get('stale-item'),
    ).toBeUndefined();
    expect(fixture.native.prepare('SELECT item_id FROM stock_items WHERE item_id = ?').get('fresh-item')).toBeTruthy();
  } finally {
    fixture.close();
  }
});

it('rolls back stale-row deletion, refreshed rows and keys as one transaction', async () => {
  const fixture = stockFixture();
  try {
    const remoteKeys = createRemoteKeysStore(fixture.database);
    const streamKey = tenantId + ':catalog:all';
    fixture.database.transaction((transaction) => {
      transaction.insert(stockItems).values({ tenantId, itemId: 'existing', name: 'Existing', active: true }).run();
      remoteKeys.writeInTransaction(transaction, streamKey, {
        cursor: 'existing-cursor',
        exhausted: true,
        updatedAt: 1,
      });
    });
    const mediator = createTransactionalRemoteMediator<{
      tenantId: string;
      itemId: string;
      name: string;
      active: boolean;
    }>(
      { database: fixture.database, remoteKeys },
      {
        tenantId,
        streamKey,
        clearRowsInTransaction(transaction) {
          transaction.delete(stockItems).where(eq(stockItems.tenantId, tenantId)).run();
        },
        fetchPage: () =>
          Promise.resolve({
            items: [{ tenantId, itemId: 'replacement', name: 'Replacement', active: true }],
            nextCursor: 'replacement-cursor',
            endOfPaginationReached: false,
          }),
        upsertRows(transaction, items) {
          for (const item of items) transaction.insert(stockItems).values(item).run();
          throw new Error('refresh failed');
        },
      },
    );

    await expect(mediator.load('refresh', new AbortController().signal)).rejects.toThrow('refresh failed');
    expect(remoteKeys.read(streamKey)).toEqual({ cursor: 'existing-cursor', exhausted: true, updatedAt: 1 });
    expect(fixture.native.prepare('SELECT item_id FROM stock_items WHERE item_id = ?').get('existing')).toBeTruthy();
    expect(
      fixture.native.prepare('SELECT item_id FROM stock_items WHERE item_id = ?').get('replacement'),
    ).toBeUndefined();
  } finally {
    fixture.close();
  }
});
