import { and, eq, sql } from 'drizzle-orm';
import type { LocalDatabase } from '../../../../shared/data/database/types';
import { outbox, syncMetadata } from '../../../../shared/data/sync/outbox.schema';
import { stockItems, stockBalances, stockMovements } from './stock.schema';
import type { StockAdjustment } from '../../domain/StockAdjustment';
import { readAdjustment } from './stock.mapper';
import { OutboxStore } from '../../../../shared/data/sync/OutboxStore';
import { stockFeatureId as featureId, stockOperationKind as operationKind } from '../stockProtocol';
import { reportError } from '../../../../shared/data/reportError';

export class StockLocalStore {
  readonly listeners = new Set<() => void>();
  private readonly operations: OutboxStore;
  constructor(
    readonly db: LocalDatabase,
    readonly tenantId: string,
  ) {
    this.operations = new OutboxStore(db, tenantId);
  }
  changed() {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        reportError('stock.local', 'observer-failed');
      }
    }
  }
  initialize(verifiedAt: number) {
    this.db
      .insert(syncMetadata)
      .values({ tenantId: this.tenantId, featureId, verifiedAt, lastSeenAt: verifiedAt })
      .onConflictDoNothing()
      .run();
    const meta = this.metadata();
    if (verifiedAt > meta.verifiedAt)
      this.db
        .update(syncMetadata)
        .set({ verifiedAt, lastSeenAt: verifiedAt, clockBlocked: false, blocked: false })
        .where(and(eq(syncMetadata.tenantId, this.tenantId), eq(syncMetadata.featureId, featureId)))
        .run();
  }
  metadata() {
    const meta = this.db
      .select()
      .from(syncMetadata)
      .where(and(eq(syncMetadata.tenantId, this.tenantId), eq(syncMetadata.featureId, featureId)))
      .get();
    if (!meta) throw new Error('Workspace metadata missing.');
    return meta;
  }
  status(status: string, verifiedAt?: number) {
    this.db
      .update(syncMetadata)
      .set({ status, ...(verifiedAt === undefined ? {} : { verifiedAt, lastSeenAt: verifiedAt, clockBlocked: false }) })
      .where(and(eq(syncMetadata.tenantId, this.tenantId), eq(syncMetadata.featureId, featureId)))
      .run();
    this.changed();
  }
  observeClock(now: number) {
    const meta = this.metadata();
    this.db
      .update(syncMetadata)
      .set({ lastSeenAt: Math.max(now, meta.lastSeenAt), clockBlocked: meta.clockBlocked || now < meta.lastSeenAt })
      .where(and(eq(syncMetadata.tenantId, this.tenantId), eq(syncMetadata.featureId, featureId)))
      .run();
    return this.metadata();
  }
  verified(serverTime: number, localTime: number) {
    const verifiedAt = Math.max(this.metadata().verifiedAt, Math.min(serverTime, localTime));
    this.status(this.metadata().status, verifiedAt);
    this.observeClock(localTime);
  }
  blockWrites() {
    this.db
      .update(syncMetadata)
      .set({ blocked: true, status: 'role-downgraded' })
      .where(and(eq(syncMetadata.tenantId, this.tenantId), eq(syncMetadata.featureId, featureId)))
      .run();
    this.changed();
  }
  rows(offset = 0) {
    return this.db
      .select({
        itemId: stockItems.itemId,
        name: stockItems.name,
        active: stockItems.active,
        confirmed: stockBalances.confirmed,
        pending: stockBalances.pending,
      })
      .from(stockItems)
      .leftJoin(
        stockBalances,
        and(eq(stockItems.tenantId, stockBalances.tenantId), eq(stockItems.itemId, stockBalances.itemId)),
      )
      .where(and(eq(stockItems.tenantId, this.tenantId), eq(stockItems.active, true)))
      .orderBy(stockItems.name, stockItems.itemId)
      .limit(201)
      .offset(offset)
      .all();
  }
  item(itemId: string) {
    return this.db
      .select({ active: stockItems.active, confirmed: stockBalances.confirmed, pending: stockBalances.pending })
      .from(stockItems)
      .leftJoin(
        stockBalances,
        and(eq(stockItems.tenantId, stockBalances.tenantId), eq(stockItems.itemId, stockBalances.itemId)),
      )
      .where(and(eq(stockItems.tenantId, this.tenantId), eq(stockItems.itemId, itemId)))
      .get();
  }
  count(state: 'pending' | 'quarantined') {
    return this.operations.count(operationKind, state);
  }
  record(operation: StockAdjustment) {
    if (operation.tenantId !== this.tenantId) throw new Error('Tenant mismatch.');
    this.db.transaction((tx) => {
      tx.update(syncMetadata)
        .set({ enqueueSequence: sql`${syncMetadata.enqueueSequence} + 1` })
        .where(and(eq(syncMetadata.tenantId, this.tenantId), eq(syncMetadata.featureId, featureId)))
        .run();
      tx.insert(stockMovements)
        .values({ ...operation, state: 'pending' })
        .run();
      tx.insert(outbox)
        .values({
          tenantId: this.tenantId,
          operationId: operation.operationId,
          actorId: operation.actorId,
          payload: JSON.stringify(operation),
          state: 'pending',
          kind: operationKind,
          sequence: sql`(select enqueue_sequence from sync_metadata where tenant_id = ${this.tenantId} and feature_id = ${featureId})`,
        })
        .run();
      tx.insert(stockBalances)
        .values({ tenantId: this.tenantId, itemId: operation.itemId, pending: operation.delta })
        .onConflictDoUpdate({
          target: [stockBalances.tenantId, stockBalances.itemId],
          set: { pending: sql`${stockBalances.pending} + ${operation.delta}` },
        })
        .run();
    });
    this.changed();
  }
  pending() {
    return this.operations.pending(operationKind, readAdjustment);
  }
  blockActor(actorId: string | undefined, now: number) {
    this.db.transaction((tx) => {
      tx.update(outbox)
        .set({ state: 'quarantined', reason: 'revoked' })
        .where(
          and(
            eq(outbox.tenantId, this.tenantId),
            eq(outbox.kind, operationKind),
            actorId ? eq(outbox.actorId, actorId) : undefined,
            eq(outbox.state, 'pending'),
          ),
        )
        .run();
      tx.update(stockMovements)
        .set({ state: 'quarantined' })
        .where(
          and(
            eq(stockMovements.tenantId, this.tenantId),
            actorId ? eq(stockMovements.actorId, actorId) : undefined,
            eq(stockMovements.state, 'pending'),
          ),
        )
        .run();
      tx.delete(stockMovements)
        .where(and(eq(stockMovements.tenantId, this.tenantId), eq(stockMovements.state, 'confirmed')))
        .run();
      tx.delete(stockBalances).where(eq(stockBalances.tenantId, this.tenantId)).run();
      tx.delete(stockItems).where(eq(stockItems.tenantId, this.tenantId)).run();
      tx.update(syncMetadata)
        .set({ blocked: true, status: 'revoked-evidence-pending', revokedAt: now, evidenceExpiresAt: null })
        .where(and(eq(syncMetadata.tenantId, this.tenantId), eq(syncMetadata.featureId, featureId)))
        .run();
    });
    this.changed();
  }
  quarantine(operationId: string, reason: string) {
    this.db.transaction((tx) => {
      tx.update(outbox)
        .set({ state: 'quarantined', reason })
        .where(
          and(eq(outbox.tenantId, this.tenantId), eq(outbox.kind, operationKind), eq(outbox.operationId, operationId)),
        )
        .run();
      tx.update(stockMovements)
        .set({ state: 'quarantined' })
        .where(and(eq(stockMovements.tenantId, this.tenantId), eq(stockMovements.operationId, operationId)))
        .run();
    });
    this.changed();
  }
  reviewReport() {
    return this.operations.review(operationKind);
  }
  evidenceQueue() {
    return this.operations.review(operationKind).flatMap((row) => {
      try {
        return [
          {
            operation: readAdjustment(row.payload),
            evidenceId: row.evidenceId,
            reason: row.reason,
            retryAt: row.evidenceRetryAt,
          },
        ];
      } catch {
        return [];
      }
    });
  }
  markEvidence(operationId: string, evidenceId: string) {
    this.db
      .update(outbox)
      .set({ evidenceId })
      .where(
        and(eq(outbox.tenantId, this.tenantId), eq(outbox.kind, operationKind), eq(outbox.operationId, operationId)),
      )
      .run();
  }
  evidenceFailed(operationId: string, now: number, permanent = false) {
    const row = this.reviewReport().find((entry) => entry.operationId === operationId);
    if (!row) return;
    const attempts = Math.min(row.evidenceAttempts + 1, 30);
    this.db
      .update(outbox)
      .set({
        evidenceAttempts: attempts,
        evidenceRetryAt: permanent ? Number.MAX_SAFE_INTEGER : now + Math.min(300000, 1000 * 2 ** attempts),
      })
      .where(
        and(eq(outbox.tenantId, this.tenantId), eq(outbox.kind, operationKind), eq(outbox.operationId, operationId)),
      )
      .run();
  }
  purgeOperationalData(status = 'revoked') {
    this.db.transaction((tx) => {
      tx.delete(outbox)
        .where(and(eq(outbox.tenantId, this.tenantId), eq(outbox.kind, operationKind)))
        .run();
      tx.delete(stockMovements).where(eq(stockMovements.tenantId, this.tenantId)).run();
      tx.delete(stockBalances).where(eq(stockBalances.tenantId, this.tenantId)).run();
      tx.delete(stockItems).where(eq(stockItems.tenantId, this.tenantId)).run();
      tx.update(syncMetadata)
        .set({ status, blocked: true })
        .where(and(eq(syncMetadata.tenantId, this.tenantId), eq(syncMetadata.featureId, featureId)))
        .run();
    });
    this.changed();
  }
}
