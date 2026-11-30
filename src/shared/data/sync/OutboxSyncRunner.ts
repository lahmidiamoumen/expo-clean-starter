import { and, eq } from 'drizzle-orm';
import type { LocalDatabase } from '../database/types';
import type { OutboxStore } from './OutboxStore';
import { outbox } from './outbox.schema';

type Transaction = Parameters<Parameters<LocalDatabase['transaction']>[0]>[0];
type Operation = { readonly tenantId: string; readonly operationId: string; readonly actorId: string };

type UploadDecision<Receipt> =
  | { readonly type: 'ok'; readonly receipt: Receipt }
  | { readonly type: 'rejected'; readonly code: string; readonly reason: string }
  | { readonly type: 'retry'; readonly error: string };

type OutboxRunResult<T> =
  | { readonly type: 'drained' }
  | { readonly type: 'stopped' }
  | { readonly type: 'retry'; readonly error: string }
  | { readonly type: 'rejected'; readonly code: string; readonly operation: T };

interface OutboxUploadHandler<T extends Operation, Receipt> {
  readonly kind: string;
  readonly decode: (payload: string) => T;
  readonly upload: (operation: T) => Promise<UploadDecision<Receipt>>;
  readonly accepted: (transaction: Transaction, operation: T, receipt: Receipt) => void;
  readonly rejected: (transaction: Transaction, operation: T, code: string, reason: string) => void;
  readonly stopAfterReject?: (code: string) => boolean;
  readonly shouldStop?: () => boolean;
}

export class OutboxSyncRunner {
  private stopped = false;

  constructor(
    private readonly db: LocalDatabase,
    private readonly tenantId: string,
    private readonly outboxStore: OutboxStore,
    private readonly changed: () => void,
  ) {}

  private shouldStop<T extends Operation, Receipt>(handler: OutboxUploadHandler<T, Receipt>) {
    return this.stopped || Boolean(handler.shouldStop?.());
  }

  private applyDecision<T extends Operation, Receipt>(
    handler: OutboxUploadHandler<T, Receipt>,
    operation: T,
    decision: UploadDecision<Receipt>,
  ): OutboxRunResult<T> | undefined {
    if (decision.type === 'retry') return decision;
    if (decision.type === 'rejected') {
      this.db.transaction((transaction) => {
        handler.rejected(transaction, operation, decision.code, decision.reason);
        transaction
          .update(outbox)
          .set({ state: 'quarantined', reason: decision.reason })
          .where(
            and(
              eq(outbox.tenantId, this.tenantId),
              eq(outbox.kind, handler.kind),
              eq(outbox.operationId, operation.operationId),
            ),
          )
          .run();
      });
      this.changed();
      return handler.stopAfterReject?.(decision.code)
        ? { type: 'rejected', code: decision.code, operation }
        : undefined;
    }
    this.db.transaction((transaction) => {
      handler.accepted(transaction, operation, decision.receipt);
      transaction
        .delete(outbox)
        .where(
          and(
            eq(outbox.tenantId, this.tenantId),
            eq(outbox.kind, handler.kind),
            eq(outbox.operationId, operation.operationId),
          ),
        )
        .run();
    });
    this.changed();
    return undefined;
  }

  async drain<T extends Operation, Receipt>(handler: OutboxUploadHandler<T, Receipt>): Promise<OutboxRunResult<T>> {
    while (this.outboxStore.count(handler.kind, 'pending') > 0) {
      const pending = this.outboxStore.pending(handler.kind, handler.decode);
      for (const operation of pending) {
        if (this.shouldStop(handler)) return { type: 'stopped' };
        const decision = await handler.upload(operation);
        if (this.shouldStop(handler)) return { type: 'stopped' };
        const result = this.applyDecision(handler, operation, decision);
        if (result) return result;
      }
    }
    return this.shouldStop(handler) ? { type: 'stopped' } : { type: 'drained' };
  }

  stop() {
    this.stopped = true;
  }
}
