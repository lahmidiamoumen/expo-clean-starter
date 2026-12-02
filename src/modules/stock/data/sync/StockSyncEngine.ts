import { and, count, eq } from 'drizzle-orm';
import type { StockLocalStore } from '../local/StockLocalStore';
import { stockMovements } from '../local/stock.schema';
import { applyAcceptedMovement, applyChanges, applySnapshot } from '../local/reconcile';
import type { RemoteStockSource } from '../remote/RemoteStockSource';
import type { ErrorReporter } from '../../../../shared/domain/ErrorReporter';
import { reportError } from '../../../../shared/data/reportError';
import type { EvidenceReason } from '../remote/RemoteStockSource';
import type { AccessStateReporter } from '../../../../shared/domain/AccessState';
import { isIntegrityFailure } from '../../../../shared/data/database/integrity';
import { OutboxStore } from '../../../../shared/data/sync/OutboxStore';
import { OutboxSyncRunner } from '../../../../shared/data/sync/OutboxSyncRunner';
import { stockOperationKind } from '../stockProtocol';
import { readAdjustment } from '../local/stock.mapper';
import { recoverStockAccess, reportStockAccessError, type SyncState } from './accessState';

export class StockSyncEngine {
  private running: Promise<SyncState> | null = null;
  private stopped = false;
  private halted = false;
  private readonly uploader: OutboxSyncRunner;
  private readonly now: () => number;
  private readonly accessState?: AccessStateReporter;
  constructor(
    private readonly store: StockLocalStore,
    private readonly source: RemoteStockSource,
    private readonly report: ErrorReporter = reportError,
    runtime: (() => number) | { now?: () => number; accessState?: AccessStateReporter } = {},
  ) {
    this.now = typeof runtime === 'function' ? runtime : (runtime.now ?? Date.now);
    this.accessState = typeof runtime === 'function' ? undefined : runtime.accessState;
    this.uploader = new OutboxSyncRunner(store.db, store.tenantId, new OutboxStore(store.db, store.tenantId), () =>
      store.changed(),
    );
  }
  synchronize() {
    if (this.stopped || this.halted || this.store.metadata().status === 'integrity-error')
      return Promise.resolve(this.state());
    this.running ??= this.perform()
      .catch((error: unknown): SyncState => {
        this.report('stock.sync', 'local-sync-failed');
        this.halted = isIntegrityFailure(error);
        if (!this.stopped) {
          try {
            this.store.status(this.halted ? 'integrity-error' : 'storage-unavailable');
          } catch {
            this.report('stock.sync', 'status-write-failed');
          }
        }
        return 'pending';
      })
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }
  private state(): SyncState {
    const status = this.store.metadata().status;
    if (status === 'revoked') return 'revoked';
    if (status === 'session-expired') return 'reauth_required';
    if (status === 'access-denied' || status === 'role-downgraded') return 'access_revoked';
    return status === 'online' ? 'idle' : 'pending';
  }
  private async submitEvidence() {
    const allowed = new Set<EvidenceReason>(['revoked', 'id-reused', 'invalid-operation']);
    for (const row of this.store
      .evidenceQueue()
      .filter((entry) => !entry.evidenceId && entry.retryAt <= this.now())
      .slice(0, 20)) {
      if (!row.reason || !allowed.has(row.reason as EvidenceReason)) continue;
      const result = await this.source.submitEvidence(row.operation, row.reason as EvidenceReason);
      if (this.stopped) return false;
      if (!result.ok) {
        reportStockAccessError(this.accessState, result.error);
        this.store.evidenceFailed(
          row.operation.operationId,
          this.now(),
          result.error === 'invalid-operation' || result.error === 'id-reused',
        );
        continue;
      }
      this.store.markEvidence(row.operation.operationId, result.value.evidenceId);
    }
    const metadata = this.store.metadata();
    if (metadata.revokedAt !== null) {
      // Undecodable evidence also requires a server receipt or explicit disposal.
      if (this.store.reviewReport().every((row) => row.evidenceId !== null)) this.store.purgeOperationalData();
      else
        this.store.status(
          this.store.reviewReport().some((row) => row.evidenceRetryAt === Number.MAX_SAFE_INTEGER)
            ? 'revoked-evidence-rejected'
            : 'revoked-evidence-pending',
        );
      return false;
    }
    return true;
  }
  private async pushPending() {
    const result = await this.uploader.drain({
      kind: stockOperationKind,
      decode: readAdjustment,
      upload: async (operation) => {
        const response = await this.source.push(operation);
        if (response.ok) {
          this.store.verified(response.value.serverTime, this.now());
          return { type: 'accepted', receipt: response.value };
        }
        if (
          response.error === 'revoked' ||
          response.error === 'session-expired' ||
          response.error === 'access-denied'
        ) {
          reportStockAccessError(this.accessState, response.error);
          return { type: 'access_denied', code: response.error, reason: response.error };
        }
        if (response.error === 'id-reused' || response.error === 'invalid-operation') {
          return { type: 'durably_rejected', code: response.error, reason: response.error };
        }
        return { type: 'retryable_failure', code: response.error, reason: response.error };
      },
      accepted: (transaction, _operation, receipt) => {
        applyAcceptedMovement(transaction, this.store.tenantId, {
          kind: 'movement',
          seq: receipt.seq,
          movement: receipt,
        });
      },
      rejected: (transaction, operation) => {
        transaction
          .update(stockMovements)
          .set({ state: 'quarantined' })
          .where(
            and(
              eq(stockMovements.tenantId, this.store.tenantId),
              eq(stockMovements.operationId, operation.operationId),
            ),
          )
          .run();
      },
      shouldStop: () =>
        this.stopped ||
        (this.accessState?.getSnapshot().status !== undefined && this.accessState.getSnapshot().status !== 'active'),
    });
    if (result.type === 'access_denied') {
      if (result.code === 'revoked') {
        this.accessState?.report({ status: 'revoked', reason: 'revoked' });
        this.store.blockActor(result.operation.actorId, this.now());
        await this.submitEvidence();
      } else {
        this.store.status(result.code);
      }
      return false;
    }
    if (result.type === 'retryable_failure') this.store.status(result.code);
    return result.type === 'drained';
  }
  private async revoked() {
    this.accessState?.report({ status: 'revoked', reason: 'revoked' });
    this.store.blockActor(undefined, this.now());
    await this.submitEvidence();
    return false;
  }
  private async verifyRead(serverTime: number) {
    if (this.source.canWrite) {
      const permission = await this.source.canWrite();
      if (this.stopped) return false;
      if (!permission.ok) {
        reportStockAccessError(this.accessState, permission.error);
        this.store.status(permission.error);
        return false;
      }
      if (!permission.value) {
        this.store.blockWrites();
        this.accessState?.report({ status: 'revoked', reason: 'membership-removed' });
      }
    }
    this.store.verified(serverTime, this.now());
    return true;
  }
  private async receiveSnapshot(minimumCursor: number) {
    const snapshot = await this.source.snapshot(
      this.store.reviewReport().map((row) => row.operationId),
      () => this.stopped,
    );
    if (this.stopped) return false;
    if (!snapshot.ok) {
      reportStockAccessError(this.accessState, snapshot.error);
      if (snapshot.error === 'revoked') return this.revoked();
      this.store.status(snapshot.error);
      return false;
    }
    if (!(await this.verifyRead(snapshot.value.serverTime))) return false;
    if (snapshot.value.cursor < minimumCursor) {
      this.store.status('invalid-response');
      return false;
    }
    if (this.store.count('pending') !== 0) return false;
    const reconciled = new Set(snapshot.value.operations?.map((row) => row.operationId));
    if (this.store.reviewReport().some((row) => !reconciled.has(row.operationId))) {
      this.store.status('invalid-response');
      return false;
    }
    applySnapshot(this.store.db, this.store.tenantId, snapshot.value);
    return true;
  }
  private async receivePage(cursor: number) {
    const page = await this.source.pull(cursor);
    if (this.stopped) return false;
    if (!page.ok) {
      reportStockAccessError(this.accessState, page.error);
      if (page.error === 'cursor-expired' && this.store.count('pending') === 0) return this.receiveSnapshot(cursor);
      if (page.error === 'revoked') return this.revoked();
      this.store.status(page.error);
      return false;
    }
    if (!(await this.verifyRead(page.value.serverTime))) return false;
    applyChanges(this.store.db, this.store.tenantId, page.value.changes, page.value.cursor);
    return true;
  }
  private receive() {
    const metadata = this.store.metadata();
    const ledgerSize =
      this.store.db
        .select({ n: count() })
        .from(stockMovements)
        .where(eq(stockMovements.tenantId, this.store.tenantId))
        .get()?.n ?? 0;
    const needsSnapshot =
      (metadata.cursor === 0 || ledgerSize > 1000) &&
      this.store.count('pending') === 0 &&
      this.store.count('quarantined') === 0;
    return needsSnapshot ? this.receiveSnapshot(metadata.cursor) : this.receivePage(metadata.cursor);
  }
  private async perform(): Promise<SyncState> {
    const savedStatus = this.store.metadata().status;
    const accessRecovery = await recoverStockAccess(
      this.accessState,
      savedStatus,
      () => this.submitEvidence(),
      () => this.state(),
    );
    if (accessRecovery) return accessRecovery;
    this.store.status('syncing');
    if (!(await this.submitEvidence())) return this.state();
    for (let batch = 0; batch < 20 && !this.stopped; batch++) {
      const before = this.store.metadata().cursor;
      if (!(await this.pushPending()) || !(await this.submitEvidence()) || !(await this.receive())) return this.state();
      if (this.store.count('pending') === 0 && this.store.metadata().cursor === before) {
        this.store.status('online');
        return 'idle';
      }
      // Yield between bounded batches so long queues do not monopolize the JS thread.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
    if (!this.stopped) this.store.status('syncing');
    return this.state();
  }
  stop() {
    this.stopped = true;
    this.uploader.stop();
    return this.running ?? Promise.resolve(this.state());
  }
}
