import { and, eq, sql } from 'drizzle-orm';
import type { LocalDatabase } from '../../../../shared/data/database/types';
import { stockItems, stockBalances, stockMovements } from './stock.schema';
import { outbox } from '../../../../shared/data/sync/outbox.schema';
import { applySyncPage } from '../../../../shared/data/sync/applySyncPage';
import type { StockChange, StockSnapshot } from '../remote/RemoteStockSource';
import { stockFeatureId, stockOperationKind } from '../stockProtocol';
import { DatabaseIntegrityError } from '../../../../shared/data/database/integrity';

type Transaction = Parameters<Parameters<LocalDatabase['transaction']>[0]>[0];

function applyCatalog(tx: Transaction, tenantId: string, change: Extract<StockChange, { kind: 'catalog' }>) {
  tx.insert(stockItems)
    .values({ tenantId, ...change.item })
    .onConflictDoUpdate({ target: [stockItems.tenantId, stockItems.itemId], set: change.item })
    .run();
}

function applyResolution(tx: Transaction, tenantId: string, change: Extract<StockChange, { kind: 'resolution' }>) {
  const key = and(eq(stockMovements.tenantId, tenantId), eq(stockMovements.operationId, change.operationId));
  const existing = tx.select().from(stockMovements).where(key).get();
  if (change.outcome === 'rejected' && existing && existing.state !== 'rejected' && existing.state !== 'confirmed') {
    tx.update(stockBalances)
      .set({ pending: sql`${stockBalances.pending} - ${existing.delta}` })
      .where(and(eq(stockBalances.tenantId, tenantId), eq(stockBalances.itemId, existing.itemId)))
      .run();
    tx.update(stockMovements).set({ state: 'rejected', serverSeq: change.seq }).where(key).run();
  }
  tx.delete(outbox)
    .where(
      and(
        eq(outbox.tenantId, tenantId),
        eq(outbox.kind, stockOperationKind),
        eq(outbox.operationId, change.operationId),
      ),
    )
    .run();
}

function applyMovement(
  tx: Transaction,
  tenantId: string,
  change: Extract<StockChange, { kind: 'movement' }>,
  removeOutbox = true,
) {
  const movement = change.movement;
  if (movement.tenantId !== tenantId) throw new DatabaseIntegrityError('Remote tenant mismatch.');
  const key = and(eq(stockMovements.tenantId, tenantId), eq(stockMovements.operationId, movement.operationId));
  const existing = tx.select().from(stockMovements).where(key).get();
  const fields = ['delta', 'itemId', 'actorId', 'recordedAt'] as const;
  if (existing && fields.some((field) => existing[field] !== movement[field]))
    throw new DatabaseIntegrityError('Remote operation mismatch.');
  if (existing?.state === 'confirmed') {
    if (existing.serverSeq !== movement.seq) throw new DatabaseIntegrityError('Remote sequence changed.');
    return;
  }
  tx.insert(stockMovements)
    .values({ ...movement, serverSeq: movement.seq, state: 'confirmed' })
    .onConflictDoUpdate({
      target: [stockMovements.tenantId, stockMovements.operationId],
      set: { state: 'confirmed', serverSeq: movement.seq },
    })
    .run();
  const pendingDelta = existing ? movement.delta : 0;
  tx.insert(stockBalances)
    .values({ tenantId, itemId: movement.itemId, confirmed: movement.delta })
    .onConflictDoUpdate({
      target: [stockBalances.tenantId, stockBalances.itemId],
      set: {
        confirmed: sql`${stockBalances.confirmed} + ${movement.delta}`,
        pending: sql`${stockBalances.pending} - ${pendingDelta}`,
      },
    })
    .run();
  if (removeOutbox)
    tx.delete(outbox)
      .where(
        and(
          eq(outbox.tenantId, tenantId),
          eq(outbox.kind, stockOperationKind),
          eq(outbox.operationId, movement.operationId),
        ),
      )
      .run();
}

function applyChangesToTransaction(tx: Transaction, tenantId: string, changes: StockChange[]) {
  for (const change of changes) {
    if (change.kind === 'catalog') applyCatalog(tx, tenantId, change);
    else if (change.kind === 'resolution') applyResolution(tx, tenantId, change);
    else if (change.kind === 'movement') applyMovement(tx, tenantId, change);
  }
}

export function applyAcceptedMovement(
  tx: Transaction,
  tenantId: string,
  change: Extract<StockChange, { kind: 'movement' }>,
) {
  applyMovement(tx, tenantId, change, false);
}

export function applyChanges(db: LocalDatabase, tenantId: string, changes: StockChange[], cursor?: number) {
  if (cursor === undefined) db.transaction((tx) => applyChangesToTransaction(tx, tenantId, changes));
  else
    applySyncPage({
      db,
      tenantId,
      featureId: stockFeatureId,
      cursor,
      apply: (tx) => applyChangesToTransaction(tx, tenantId, changes),
    });
}
export function applySnapshot(db: LocalDatabase, tenantId: string, snapshot: StockSnapshot) {
  applySyncPage({
    db,
    tenantId,
    featureId: stockFeatureId,
    cursor: snapshot.cursor,
    apply: (tx) => {
      const queued = tx
        .select()
        .from(outbox)
        .where(and(eq(outbox.tenantId, tenantId), eq(outbox.kind, stockOperationKind)))
        .all();
      if (queued.some((row) => row.state === 'pending')) throw new Error('Unresolved outbox.');
      const retained = retainQuarantine(
        tx,
        tenantId,
        snapshot,
        queued.map((row) => row.operationId),
      );
      tx.delete(stockItems).where(eq(stockItems.tenantId, tenantId)).run();
      tx.delete(stockBalances).where(eq(stockBalances.tenantId, tenantId)).run();
      tx.delete(stockMovements).where(eq(stockMovements.tenantId, tenantId)).run();
      for (const movement of retained) {
        tx.insert(stockMovements)
          .values({ ...movement, state: 'quarantined' })
          .run();
      }
      for (let offset = 0; offset < snapshot.items.length; offset += 100) {
        tx.insert(stockItems)
          .values(snapshot.items.slice(offset, offset + 100).map((item) => ({ tenantId, ...item })))
          .run();
      }
      for (let offset = 0; offset < snapshot.balances.length; offset += 100) {
        tx.insert(stockBalances)
          .values(
            snapshot.balances
              .slice(offset, offset + 100)
              .map((balance) => ({ tenantId, itemId: balance.itemId, confirmed: balance.quantity })),
          )
          .run();
      }
      for (const movement of retained) {
        tx.insert(stockBalances)
          .values({ tenantId, itemId: movement.itemId, pending: movement.delta })
          .onConflictDoUpdate({
            target: [stockBalances.tenantId, stockBalances.itemId],
            set: { pending: sql`${stockBalances.pending} + ${movement.delta}` },
          })
          .run();
      }
    },
  });
}

function retainQuarantine(tx: Transaction, tenantId: string, snapshot: StockSnapshot, ids: string[]) {
  const states = new Map(snapshot.operations?.map((row) => [row.operationId, row]));
  if (ids.some((id) => !states.has(id))) throw new Error('Incomplete snapshot reconciliation.');
  const movements = tx.select().from(stockMovements).where(eq(stockMovements.tenantId, tenantId)).all();
  const fields = ['tenantId', 'actorId', 'itemId', 'delta', 'recordedAt', 'operationId'] as const;
  return movements.filter((movement) => {
    if (!ids.includes(movement.operationId)) return false;
    const state = states.get(movement.operationId);
    const canonical = state?.operation;
    if (!canonical || state.state === 'quarantined' || fields.some((field) => canonical[field] !== movement[field]))
      return true;
    tx.delete(outbox)
      .where(
        and(
          eq(outbox.tenantId, tenantId),
          eq(outbox.kind, stockOperationKind),
          eq(outbox.operationId, movement.operationId),
        ),
      )
      .run();
    return false;
  });
}
