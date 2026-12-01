import { eq } from 'drizzle-orm';
import { stockItems } from '../../src/modules/stock/data/local/CatalogItem.schema.generated';
import { createRemoteKeysStore } from '../../src/shared/data/paging/remote/RemoteKeysStore';
import { createTransactionalRemoteMediator } from '../../src/shared/data/paging/remote/createTransactionalRemoteMediator';
import { stockFixture, tenantId } from '../support/stock';

it('loads the persisted cursor and commits rows with each cursor in one transaction', async () => {
  const fixture = stockFixture();
  try {
    const remoteKeys = createRemoteKeysStore(fixture.database);
    const cursors: (string | null)[] = [];
    const mediator = createTransactionalRemoteMediator<{
      tenantId: string;
      itemId: string;
      name: string;
      active: boolean;
    }>(
      { database: fixture.database, remoteKeys, now: () => 789 },
      {
        tenantId,
        streamKey: tenantId + ':catalog:all',
        clearRowsInTransaction(transaction) {
          transaction.delete(stockItems).where(eq(stockItems.tenantId, tenantId)).run();
        },
        fetchPage(cursor) {
          cursors.push(cursor);
          return Promise.resolve(
            cursor === null
              ? {
                  items: [{ tenantId, itemId: 'remote-1', name: 'Remote one', active: true }],
                  nextCursor: 'remote-1',
                  endOfPaginationReached: false,
                }
              : {
                  items: [{ tenantId, itemId: 'remote-2', name: 'Remote two', active: true }],
                  nextCursor: null,
                  endOfPaginationReached: true,
                },
          );
        },
        upsertRows(transaction, items) {
          for (const item of items) transaction.insert(stockItems).values(item).run();
        },
      },
    );

    expect(await mediator.load('refresh', new AbortController().signal)).toEqual({
      endOfPaginationReached: false,
      cursorProgressed: true,
    });
    expect(remoteKeys.read(tenantId + ':catalog:all')).toEqual({
      cursor: 'remote-1',
      exhausted: false,
      updatedAt: 789,
    });
    expect(await mediator.load('append', new AbortController().signal)).toEqual({
      endOfPaginationReached: true,
      cursorProgressed: true,
    });
    expect(await mediator.load('append', new AbortController().signal)).toEqual({
      endOfPaginationReached: true,
      cursorProgressed: false,
    });
    expect(cursors).toEqual([null, 'remote-1']);
    expect(fixture.native.prepare('SELECT item_id FROM stock_items WHERE item_id LIKE ?').all('remote-%')).toHaveLength(
      2,
    );
  } finally {
    fixture.close();
  }
});

it('rolls back downloaded rows and keys together when a page write fails', async () => {
  const fixture = stockFixture();
  try {
    const remoteKeys = createRemoteKeysStore(fixture.database);
    const mediator = createTransactionalRemoteMediator<{
      tenantId: string;
      itemId: string;
      name: string;
      active: boolean;
    }>(
      { database: fixture.database, remoteKeys },
      {
        tenantId,
        streamKey: tenantId + ':catalog:all',
        clearRowsInTransaction(transaction) {
          transaction.delete(stockItems).where(eq(stockItems.tenantId, tenantId)).run();
        },
        fetchPage() {
          return Promise.resolve({
            items: [{ tenantId, itemId: 'remote-failed', name: 'Remote failed', active: true }],
            nextCursor: 'remote-failed',
            endOfPaginationReached: false,
          });
        },
        upsertRows(transaction, items) {
          for (const item of items) transaction.insert(stockItems).values(item).run();
          throw new Error('row validation failed');
        },
      },
    );

    await expect(mediator.load('refresh', new AbortController().signal)).rejects.toThrow('row validation failed');
    expect(remoteKeys.read(tenantId + ':catalog:all')).toBeUndefined();
    expect(
      fixture.native.prepare('SELECT item_id FROM stock_items WHERE item_id = ?').get('remote-failed'),
    ).toBeUndefined();
  } finally {
    fixture.close();
  }
});

it('does not commit a non-advancing cursor page', async () => {
  const fixture = stockFixture();
  try {
    const remoteKeys = createRemoteKeysStore(fixture.database);
    fixture.database.transaction((transaction) => {
      remoteKeys.writeInTransaction(transaction, tenantId + ':catalog:all', {
        cursor: 'current',
        exhausted: false,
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
        streamKey: tenantId + ':catalog:all',
        clearRowsInTransaction(transaction) {
          transaction.delete(stockItems).where(eq(stockItems.tenantId, tenantId)).run();
        },
        fetchPage() {
          return Promise.resolve({
            items: [{ tenantId, itemId: 'remote-stalled', name: 'Remote stalled', active: true }],
            nextCursor: 'current',
            endOfPaginationReached: false,
          });
        },
        upsertRows(transaction, items) {
          for (const item of items) transaction.insert(stockItems).values(item).run();
        },
      },
    );

    expect(await mediator.load('append', new AbortController().signal)).toEqual({
      endOfPaginationReached: false,
      cursorProgressed: false,
    });
    expect(
      fixture.native.prepare('SELECT item_id FROM stock_items WHERE item_id = ?').get('remote-stalled'),
    ).toBeUndefined();
  } finally {
    fixture.close();
  }
});

it('does not commit a page cancelled after fetch and before the SQLite transaction', async () => {
  const fixture = stockFixture();
  try {
    const remoteKeys = createRemoteKeysStore(fixture.database);
    let resolvePage:
      | ((page: {
          items: readonly { tenantId: string; itemId: string; name: string; active: boolean }[];
          nextCursor: string | null;
          endOfPaginationReached: boolean;
        }) => void)
      | undefined;
    const mediator = createTransactionalRemoteMediator<{
      tenantId: string;
      itemId: string;
      name: string;
      active: boolean;
    }>(
      { database: fixture.database, remoteKeys },
      {
        tenantId,
        streamKey: tenantId + ':catalog:all',
        clearRowsInTransaction(transaction) {
          transaction.delete(stockItems).where(eq(stockItems.tenantId, tenantId)).run();
        },
        fetchPage() {
          return new Promise((resolve) => {
            resolvePage = resolve;
          });
        },
        upsertRows(transaction, items) {
          for (const item of items) transaction.insert(stockItems).values(item).run();
        },
      },
    );
    const controller = new AbortController();
    const request = mediator.load('refresh', controller.signal);
    controller.abort();
    resolvePage?.({
      items: [{ tenantId, itemId: 'remote-cancelled', name: 'Remote cancelled', active: true }],
      nextCursor: 'remote-cancelled',
      endOfPaginationReached: false,
    });

    await expect(request).rejects.toMatchObject({ name: 'AbortError' });
    expect(remoteKeys.read(tenantId + ':catalog:all')).toBeUndefined();
    expect(
      fixture.native.prepare('SELECT item_id FROM stock_items WHERE item_id = ?').get('remote-cancelled'),
    ).toBeUndefined();
  } finally {
    fixture.close();
  }
});
