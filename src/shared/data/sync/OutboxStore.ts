import { and, count, eq } from 'drizzle-orm';
import type { LocalDatabase } from '../database/types';
import { outbox } from './outbox.schema';
interface OutboxOperation {
  readonly tenantId: string;
  readonly operationId: string;
  readonly actorId: string;
}
export class OutboxStore {
  constructor(
    private readonly db: LocalDatabase,
    private readonly tenantId: string,
  ) {}
  count(kind: string, state: 'pending' | 'quarantined') {
    return (
      this.db
        .select({ n: count() })
        .from(outbox)
        .where(and(eq(outbox.tenantId, this.tenantId), eq(outbox.kind, kind), eq(outbox.state, state)))
        .get()?.n ?? 0
    );
  }
  pending<T extends OutboxOperation>(kind: string, decode: (payload: string) => T, limit = 50) {
    return this.db
      .select()
      .from(outbox)
      .where(and(eq(outbox.tenantId, this.tenantId), eq(outbox.kind, kind), eq(outbox.state, 'pending')))
      .orderBy(outbox.sequence, outbox.operationId)
      .limit(limit)
      .all()
      .flatMap((row) => {
        try {
          const operation = decode(row.payload);
          if (
            operation.tenantId !== row.tenantId ||
            operation.actorId !== row.actorId ||
            operation.operationId !== row.operationId
          ) {
            this.quarantine(kind, row.operationId, 'invalid-envelope');
            return [];
          }
          return [operation];
        } catch {
          this.quarantine(kind, row.operationId, 'invalid-payload');
          return [];
        }
      });
  }
  quarantine(kind: string, operationId: string, reason: string) {
    this.db
      .update(outbox)
      .set({ state: 'quarantined', reason })
      .where(and(eq(outbox.tenantId, this.tenantId), eq(outbox.kind, kind), eq(outbox.operationId, operationId)))
      .run();
  }
  review(kind: string) {
    return this.db
      .select()
      .from(outbox)
      .where(and(eq(outbox.tenantId, this.tenantId), eq(outbox.kind, kind), eq(outbox.state, 'quarantined')))
      .orderBy(outbox.sequence, outbox.operationId)
      .all();
  }
}
