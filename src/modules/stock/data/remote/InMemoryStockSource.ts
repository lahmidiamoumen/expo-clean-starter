import { adjustmentSchema } from '../local/stock.mapper';
import { success, failure } from '../../../../shared/domain/Result';
import type { Result } from '../../../../shared/domain/Result';
import type { SyncError } from '../../domain/errors';
import type { StockAdjustment } from '../../domain/StockAdjustment';
import type {
  RemoteStockSource,
  StockChange,
  StockSnapshot,
  MovementEntry,
  CatalogEntry,
  EvidenceReason,
} from './RemoteStockSource';
import type { EvidenceReviewRepository } from '../../application/ports/EvidenceReviewRepository';
import type { StockEvidence, EvidenceOutcome } from '../../domain/StockEvidence';

export class InMemoryStockSource implements RemoteStockSource, EvidenceReviewRepository {
  private readonly movements = new Map<string, MovementEntry & { serverTime: number }>();
  private readonly evidence = new Map<string, StockEvidence>();
  private readonly changes: StockChange[] = [];
  constructor(
    private readonly tenantId: string,
    private readonly actorId: string,
    private readonly catalog: CatalogEntry[],
    private readonly now = Date.now,
  ) {
    for (const item of catalog) this.changes.push({ kind: 'catalog', seq: this.changes.length + 1, item });
  }
  available = true;
  revoked = false;
  ownerAccess = true;
  private valid(operation: StockAdjustment) {
    return (
      adjustmentSchema.safeParse(operation).success && this.catalog.some((item) => item.itemId === operation.itemId)
    );
  }
  push(operation: StockAdjustment): Promise<Result<MovementEntry & { serverTime: number }, SyncError>> {
    if (!this.available) return Promise.resolve(failure('unavailable'));
    if (this.revoked || operation.actorId !== this.actorId) return Promise.resolve(failure('revoked'));
    if (operation.tenantId !== this.tenantId) return Promise.resolve(failure('invalid-operation'));
    if (!this.valid(operation)) return Promise.resolve(failure('invalid-operation'));
    const existing = this.movements.get(operation.operationId);
    if (existing) {
      const matches =
        existing.itemId === operation.itemId &&
        existing.delta === operation.delta &&
        existing.recordedAt === operation.recordedAt;
      return Promise.resolve(matches ? success(existing) : failure('id-reused'));
    }
    const movement = { ...operation, seq: this.changes.length + 1, serverTime: this.now() };
    this.movements.set(operation.operationId, movement);
    this.changes.push({ kind: 'movement', seq: movement.seq, movement });
    return Promise.resolve(success(movement));
  }
  submitEvidence(operation: StockAdjustment, reason: EvidenceReason): ReturnType<RemoteStockSource['submitEvidence']> {
    if (!this.available) return Promise.resolve(failure('unavailable'));
    if (operation.actorId !== this.actorId) return Promise.resolve(failure('revoked'));
    if (operation.tenantId !== this.tenantId) return Promise.resolve(failure('invalid-operation'));
    const existing = this.evidence.get(operation.operationId);
    const fields = ['actorId', 'itemId', 'delta', 'recordedAt'] as const;
    if (existing && (existing.reason !== reason || fields.some((field) => existing[field] !== operation[field])))
      return Promise.resolve(failure('id-reused'));
    if (!existing)
      this.evidence.set(operation.operationId, {
        ...operation,
        evidenceId: operation.operationId,
        reason,
        itemName: this.catalog.find((row) => row.itemId === operation.itemId)?.name ?? null,
        submittedAt: new Date(this.now()).toISOString(),
        outcome: null,
        reviewerId: null,
        decidedAt: null,
      });
    return Promise.resolve(success({ evidenceId: operation.operationId, serverTime: this.now() }));
  }
  resolveEvidence(operationId: string, outcome: 'approved' | 'rejected') {
    const result = this.decide(operationId, outcome);
    if (!result.ok) throw new Error(result.error);
  }
  private decide(operationId: string, outcome: EvidenceOutcome) {
    const evidence = this.evidence.get(operationId);
    if (!evidence) return failure('invalid-operation');
    if (evidence.outcome !== null)
      return evidence.outcome === outcome ? success(undefined) : failure('invalid-operation');
    if (outcome === 'approved' && !this.movements.has(operationId)) {
      const movement = { ...evidence, seq: this.changes.length + 1, serverTime: this.now() };
      this.movements.set(operationId, movement);
      this.changes.push({ kind: 'movement', seq: movement.seq, movement });
    }
    evidence.outcome = outcome;
    evidence.reviewerId = this.actorId;
    evidence.decidedAt = new Date(this.now()).toISOString();
    const seq = this.changes.length + 1;
    this.changes.push({ kind: 'resolution', seq, operationId, outcome });
    return success(undefined);
  }
  listEvidence(after?: string): ReturnType<EvidenceReviewRepository['listEvidence']> {
    if (!this.available) return Promise.resolve(failure('unavailable'));
    if (!this.ownerAccess || this.revoked) return Promise.resolve(failure('access-denied'));
    const evidence = [...this.evidence.values()]
      .filter((row) => row.outcome === null && row.evidenceId > (after ?? ''))
      .sort((a, b) => a.evidenceId.localeCompare(b.evidenceId))
      .slice(0, 200);
    return Promise.resolve(
      success({
        evidence,
        nextEvidenceId: evidence.length === 200 ? (evidence.at(-1)?.evidenceId ?? null) : null,
        serverTime: this.now(),
      }),
    );
  }
  getEvidence(evidenceId: string): ReturnType<EvidenceReviewRepository['getEvidence']> {
    if (!this.available) return Promise.resolve(failure('unavailable'));
    if (!this.ownerAccess || this.revoked) return Promise.resolve(failure('access-denied'));
    const row = this.evidence.get(evidenceId);
    return Promise.resolve(row ? success({ ...row }) : failure('invalid-operation'));
  }
  decideEvidence(evidenceId: string, outcome: EvidenceOutcome): ReturnType<EvidenceReviewRepository['decideEvidence']> {
    if (!this.available) return Promise.resolve(failure('unavailable'));
    if (!this.ownerAccess || this.revoked) return Promise.resolve(failure('access-denied'));
    return Promise.resolve(this.decide(evidenceId, outcome));
  }
  pull(cursor: number): ReturnType<RemoteStockSource['pull']> {
    if (!this.available) return Promise.resolve(failure('unavailable'));
    if (this.revoked) return Promise.resolve(failure('revoked'));
    const changes = this.changes.filter((c) => c.seq > cursor).slice(0, 200);
    return Promise.resolve(success({ changes, cursor: changes.at(-1)?.seq ?? cursor, serverTime: this.now() }));
  }
  snapshot(operationIds: readonly string[] = []): ReturnType<RemoteStockSource['snapshot']> {
    if (!this.available) return Promise.resolve(failure('unavailable'));
    if (this.revoked) return Promise.resolve(failure('revoked'));
    const balances = new Map<string, number>();
    for (const movement of this.movements.values())
      balances.set(movement.itemId, (balances.get(movement.itemId) ?? 0) + movement.delta);
    const operations = operationIds.map((operationId) => ({
      operationId,
      state:
        this.evidence.get(operationId)?.outcome === 'rejected'
          ? ('rejected' as const)
          : this.movements.has(operationId)
            ? ('confirmed' as const)
            : ('quarantined' as const),
      operation:
        this.evidence.get(operationId)?.outcome === 'rejected'
          ? this.evidence.get(operationId)
          : (this.movements.get(operationId) ?? this.evidence.get(operationId)),
    }));
    const snapshot: StockSnapshot = {
      cursor: this.changes.length,
      items: this.catalog,
      serverTime: this.now(),
      operations,
      balances: [...balances].map(([itemId, quantity]) => ({ itemId, quantity })),
    };
    return Promise.resolve(success(snapshot));
  }
}
