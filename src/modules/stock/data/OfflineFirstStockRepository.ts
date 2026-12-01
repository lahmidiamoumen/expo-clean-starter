import { createWindowedList } from '../../../shared/data/paging/createWindowedList';
import { failure, success } from '../../../shared/domain/Result';
import type { Principal } from '../../tenancy';
import { offlineAccess } from '../../tenancy';
import { adjustmentSchema } from './local/stock.mapper';
import type { StockItemView, StockRepository, StockState } from '../application/ports/StockRepository';
import type { StockLocalStore } from './local/StockLocalStore';
import { reportError } from '../../../shared/data/reportError';

export class OfflineFirstStockRepository implements StockRepository {
  private current: StockState;
  private locked = false;
  private page = 0;
  private activeCatalogLists = 0;
  private readonly catalogUnsubscribers = new Set<() => void>();
  private readonly unsubscribe: () => void;
  constructor(
    private readonly store: StockLocalStore,
    private readonly principal: Principal,
    private readonly id: () => string,
    private readonly runtime: { now?: () => number; requestSync?: () => void } = {},
  ) {
    if (store.tenantId !== principal.tenantId) throw new Error('Wrong tenant binding.');
    this.current = this.read();
    const changed = () => {
      this.current = this.activeCatalogLists === 0 ? this.read() : this.read(this.current.items);
      for (const listener of this.listeners) listener();
    };
    store.listeners.add(changed);
    this.unsubscribe = () => store.listeners.delete(changed);
  }
  private readonly listeners = new Set<() => void>();
  private isReadOnly(metadata: ReturnType<StockLocalStore['metadata']>, now: number) {
    return (
      this.locked ||
      metadata.blocked ||
      metadata.clockBlocked ||
      now < metadata.lastSeenAt ||
      this.principal.role === 'staff' ||
      offlineAccess(metadata.verifiedAt, now) === 'read-only' ||
      metadata.status === 'integrity-error' ||
      metadata.status.startsWith('revoked')
    );
  }
  private read(items?: readonly StockState['items'][number][]): StockState {
    const metadata = this.store.metadata();
    const now = (this.runtime.now ?? Date.now)();
    const rows = items === undefined ? this.store.rows(this.page * 200, 200 + 1) : undefined;
    const catalogItems = items ?? rows?.slice(0, 200).map(toItem) ?? [];
    const quarantined = this.store.count('quarantined');
    return {
      page: this.page,
      hasMore: rows ? rows.length > 200 : this.current.hasMore,
      items: catalogItems,
      pending: this.store.count('pending'),
      quarantined,
      quarantinedOperations:
        quarantined === 0
          ? []
          : this.store
              .evidenceQueue()
              .map((entry) => ({
                operationId: entry.operation.operationId,
                itemId: entry.operation.itemId,
                delta: entry.operation.delta,
                reason: entry.reason ?? 'rejected',
                canDismiss: entry.evidenceId !== null && metadata.revokedAt === null && !this.isReadOnly(metadata, now),
              })),
      readOnly: this.isReadOnly(metadata, now),
      status: metadata.status,
    };
  }
  item(itemId: string) {
    const row = this.store.item(itemId);
    return row ? { active: row.active, onHand: (row.confirmed ?? 0) + (row.pending ?? 0) } : undefined;
  }
  snapshot() {
    return this.current;
  }
  observeCatalog(query: string, { pageSize = 50 } = {}) {
    return createWindowedList<StockItemView>({
      pageSize,
      getKey: (item) => item.itemId,
      queryWindow: (limit) => this.store.rows(0, limit, query.trim()).map(toItem),
      subscribeTable: (refresh) => {
        this.activeCatalogLists += 1;
        this.store.listeners.add(refresh);
        const unsubscribe = () => {
          this.store.listeners.delete(refresh);
          this.catalogUnsubscribers.delete(unsubscribe);
          this.activeCatalogLists -= 1;
        };
        this.catalogUnsubscribers.add(unsubscribe);
        return unsubscribe;
      },
    });
  }
  setPage(page: number) {
    this.page = Math.max(0, Math.trunc(page));
    this.store.changed();
  }
  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  record(itemId: string, delta: number, operationId?: string) {
    if (this.locked) return Promise.resolve(failure('read-only'));
    try {
      return Promise.resolve(this.recordLocal(itemId, delta, operationId));
    } catch {
      reportError('stock.repository', 'local-write-failed');
      return Promise.resolve(failure('storage-unavailable'));
    }
  }
  dismissQuarantined(operationId: string) {
    if (this.locked) return Promise.resolve(failure('read-only'));
    try {
      const metadata = this.store.observeClock((this.runtime.now ?? Date.now)());
      if (this.isReadOnly(metadata, (this.runtime.now ?? Date.now)())) return Promise.resolve(failure('read-only'));
      const result = this.store.dismissQuarantined(operationId);
      return Promise.resolve(result === 'dismissed' ? success(undefined) : failure(result));
    } catch {
      reportError('stock.repository', 'quarantine-dismiss-failed');
      return Promise.resolve(failure('storage-unavailable'));
    }
  }
  private recordLocal(itemId: string, delta: number, operationId?: string) {
    const now = (this.runtime.now ?? Date.now)();
    const metadata = this.store.observeClock(now);
    if (this.isReadOnly(metadata, now)) return failure('read-only');
    const item = this.store.item(itemId);
    if (!item?.active) return failure('unknown-item');
    const operation = adjustmentSchema.safeParse({
      operationId: operationId ?? this.id(),
      tenantId: this.principal.tenantId,
      actorId: this.principal.userId,
      itemId,
      delta,
      recordedAt: (this.runtime.now ?? Date.now)(),
    });
    if (!operation.success) return failure('invalid-adjustment');
    const saved = this.store.record(operation.data);
    if (saved === 'id-reused') return failure('id-reused');
    try {
      this.runtime.requestSync?.();
    } catch {
      reportError('stock.repository', 'sync-request-failed');
    }
    return success(undefined);
  }
  close() {
    this.locked = true;
    for (const unsubscribe of this.catalogUnsubscribers) unsubscribe();
    this.current = { ...this.current, readOnly: true };
    this.unsubscribe();
    this.listeners.clear();
  }
}

function toItem(row: ReturnType<StockLocalStore['rows']>[number]) {
  const pending = row.pending ?? 0,
    onHand = (row.confirmed ?? 0) + pending;
  return { itemId: row.itemId, name: row.name, onHand, pending, discrepancy: onHand < 0 };
}
