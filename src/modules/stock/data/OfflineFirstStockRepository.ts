import { failure, success } from '../../../shared/domain/Result';
import type { Principal } from '../../tenancy';
import { offlineAccess } from '../../tenancy';
import { adjustmentSchema } from './local/stock.mapper';
import type { StockRepository, StockState } from '../application/ports/StockRepository';
import type { StockLocalStore } from './local/StockLocalStore';
import { reportError } from '../../../shared/data/reportError';

export class OfflineFirstStockRepository implements StockRepository {
  private current: StockState;
  private locked = false;
  private page = 0;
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
      this.current = this.read();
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
  private read(): StockState {
    const metadata = this.store.metadata();
    const now = (this.runtime.now ?? Date.now)();
    const rows = this.store.rows(this.page * 200);
    return {
      page: this.page,
      hasMore: rows.length > 200,
      items: rows.slice(0, 200).map((row) => {
        const pending = row.pending ?? 0,
          onHand = (row.confirmed ?? 0) + pending;
        return { itemId: row.itemId, name: row.name, onHand, pending, discrepancy: onHand < 0 };
      }),
      pending: this.store.count('pending'),
      quarantined: this.store.count('quarantined'),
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
  record(itemId: string, delta: number) {
    if (this.locked) return Promise.resolve(failure('read-only'));
    try {
      return Promise.resolve(this.recordLocal(itemId, delta));
    } catch {
      reportError('stock.repository', 'local-write-failed');
      return Promise.resolve(failure('storage-unavailable'));
    }
  }
  private recordLocal(itemId: string, delta: number) {
    const now = (this.runtime.now ?? Date.now)();
    const metadata = this.store.observeClock(now);
    if (this.isReadOnly(metadata, now)) return failure('read-only');
    const item = this.store.item(itemId);
    if (!item?.active) return failure('unknown-item');
    const operation = adjustmentSchema.safeParse({
      operationId: this.id(),
      tenantId: this.principal.tenantId,
      actorId: this.principal.userId,
      itemId,
      delta,
      recordedAt: (this.runtime.now ?? Date.now)(),
    });
    if (!operation.success) return failure('invalid-adjustment');
    this.store.record(operation.data);
    try {
      this.runtime.requestSync?.();
    } catch {
      reportError('stock.repository', 'sync-request-failed');
    }
    return success(undefined);
  }
  close() {
    this.locked = true;
    this.current = { ...this.current, readOnly: true };
    this.unsubscribe();
    this.listeners.clear();
  }
}
