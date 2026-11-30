import { and, eq, sql } from 'drizzle-orm';
import type { LocalDatabase } from '../../../../shared/data/database/types';
import { outbox } from '../../../../shared/data/sync/outbox.schema';
import { stockBalances, stockMovements } from './stock.schema';
import { readAdjustment } from './stock.mapper';
import { stockOperationKind } from '../stockProtocol';

export class QuarantinedStockStore {
  constructor(
    private readonly db: LocalDatabase,
    private readonly tenantId: string,
    private readonly revoked: () => boolean,
    private readonly changed: () => void,
  ) {}

  queue() {
    return this.db
      .select()
      .from(outbox)
      .where(
        and(eq(outbox.tenantId, this.tenantId), eq(outbox.kind, stockOperationKind), eq(outbox.state, 'quarantined')),
      )
      .all()
      .flatMap((row) => {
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

  dismiss(operationId: string) {
    const result = this.db.transaction((tx) => {
      const row = tx
        .select()
        .from(outbox)
        .where(
          and(
            eq(outbox.tenantId, this.tenantId),
            eq(outbox.kind, stockOperationKind),
            eq(outbox.operationId, operationId),
            eq(outbox.state, 'quarantined'),
          ),
        )
        .get();
      if (!row) return 'operation-not-found' as const;
      if (this.revoked()) return 'evidence-protected' as const;
      if (!row.evidenceId) return 'evidence-pending' as const;
      const operation = readAdjustment(row.payload);
      tx.update(stockBalances)
        .set({ pending: sql`${stockBalances.pending} - ${operation.delta}` })
        .where(and(eq(stockBalances.tenantId, this.tenantId), eq(stockBalances.itemId, operation.itemId)))
        .run();
      tx.delete(stockMovements)
        .where(and(eq(stockMovements.tenantId, this.tenantId), eq(stockMovements.operationId, operationId)))
        .run();
      tx.delete(outbox)
        .where(
          and(
            eq(outbox.tenantId, this.tenantId),
            eq(outbox.kind, stockOperationKind),
            eq(outbox.operationId, operationId),
          ),
        )
        .run();
      return 'dismissed' as const;
    });
    if (result === 'dismissed') this.changed();
    return result;
  }
}
