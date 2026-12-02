import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../../../shared/data/supabase/database';
import { failure, success } from '../../../../shared/domain/Result';
import type { StockAdjustment } from '../../domain/StockAdjustment';
import type { RemoteStockSource } from './RemoteStockSource';
import { evidenceReceiptSchema, movementReceiptSchema, pageSchema, snapshotPageSchema } from './validation';
import type { StockSnapshot } from './RemoteStockSource';
import { reportError } from '../../../../shared/data/reportError';
import { readFailure } from '../../../../shared/data/supabase/readFailure';
import { adjustmentSchema } from '../local/stock.mapper';
import type { z } from 'zod';
import type { EvidenceReviewRepository } from '../../application/ports/EvidenceReviewRepository';
import type { EvidenceOutcome } from '../../domain/StockEvidence';
import { evidenceSchema, evidencePageSchema, evidenceDecisionSchema, operationStatesSchema } from './validation';

export class SupabaseStockSource implements RemoteStockSource, EvidenceReviewRepository {
  constructor(
    private readonly client: SupabaseClient<Database>,
    private readonly tenantId: string,
  ) {}
  async canWrite() {
    try {
      const { data, error, status } = await this.client
        .from('memberships')
        .select('role')
        .eq('tenant_id', this.tenantId)
        .maybeSingle();
      if (error) return failure(error.code === '42501' ? 'unavailable' : readFailure(error.code, status));
      return success(data?.role === 'owner' || data?.role === 'pharmacist');
    } catch {
      return failure('unavailable');
    }
  }
  private async request<T>(
    call: () => PromiseLike<{ data: unknown; error: { code: string; message: string } | null; status: number }>,
    schema: z.ZodType<T>,
  ) {
    try {
      const { data, error, status } = await call();
      if (error) {
        if (error.message === 'owner review denied') return failure('access-denied');
        if (error.message === 'revoked') return failure('revoked');
        if (error.message.includes('id-reused')) return failure('id-reused');
        if (error.message.includes('cursor-expired')) return failure('cursor-expired');
        if (error.code === '22023') return failure('invalid-operation');
        return failure(error.code === '42501' ? 'unavailable' : readFailure(error.code, status));
      }
      const decoded = schema.safeParse(data);
      return decoded.success ? success(decoded.data) : failure('invalid-response');
    } catch {
      reportError('stock.remote', 'request-failed');
      return failure('unavailable');
    }
  }
  async push(operation: StockAdjustment) {
    if (operation.tenantId !== this.tenantId) return failure('invalid-operation');
    if (!adjustmentSchema.safeParse(operation).success) return failure('invalid-operation');
    const result = await this.request(
      () =>
        this.client.rpc('record_stock_movement', {
          p_tenant: this.tenantId,
          p_operation: operation.operationId,
          p_item: operation.itemId,
          p_delta: operation.delta,
          p_recorded_at: operation.recordedAt,
        }),
      movementReceiptSchema,
    );
    const fields = ['operationId', 'tenantId', 'actorId', 'itemId', 'delta', 'recordedAt'] as const;
    if (result.ok && fields.some((field) => result.value[field] !== operation[field]))
      return failure('invalid-response');
    return result;
  }
  submitEvidence(operation: StockAdjustment, reason: 'revoked' | 'id-reused' | 'invalid-operation') {
    if (operation.tenantId !== this.tenantId) return Promise.resolve(failure('invalid-operation'));
    return this.request(
      () =>
        this.client.rpc('submit_rejected_evidence', {
          p_tenant: this.tenantId,
          p_operation: operation.operationId,
          p_item: operation.itemId,
          p_delta: operation.delta,
          p_recorded_at: operation.recordedAt,
          p_reason: reason,
        }),
      evidenceReceiptSchema,
    );
  }
  async pull(cursor: number) {
    const result = await this.request(
      () => this.client.rpc('pull_stock', { p_tenant: this.tenantId, p_after: cursor }),
      pageSchema,
    );
    if (result.ok) {
      const expected = result.value.changes.at(-1)?.seq ?? cursor;
      if (result.value.cursor !== expected || result.value.changes.some((c) => c.seq <= cursor))
        return failure('invalid-response');
    }
    return result;
  }
  async snapshot(operationIds: readonly string[] = [], shouldStop: () => boolean = () => false) {
    const snapshot: StockSnapshot = { cursor: 0, items: [], balances: [], serverTime: 0 };
    let after: string | undefined;
    for (let page = 0; page < 250; page++) {
      if (shouldStop()) return failure('unavailable');
      const result = await this.request(
        () =>
          this.client.rpc('stock_snapshot_page', {
            p_tenant: this.tenantId,
            p_after: after,
            p_cursor: after === undefined ? undefined : snapshot.cursor,
          }),
        snapshotPageSchema,
      );
      if (!result.ok) return result;
      const value = result.value;
      if (
        (after !== undefined && value.cursor !== snapshot.cursor) ||
        value.items.some((item, i) => item.itemId <= (value.items[i - 1]?.itemId ?? after ?? ''))
      )
        return failure('invalid-response');
      snapshot.cursor = value.cursor;
      snapshot.serverTime = value.serverTime;
      snapshot.items.push(...value.items);
      snapshot.balances.push(...value.balances);
      if (value.nextItemId === null) return this.snapshotOperations(snapshot, operationIds, shouldStop);
      after = value.nextItemId;
    }
    return failure('invalid-response');
  }
  private async snapshotOperations(snapshot: StockSnapshot, ids: readonly string[], shouldStop: () => boolean) {
    if (ids.length === 0) return success(snapshot);
    const operations: NonNullable<StockSnapshot['operations']> = [];
    for (let offset = 0; offset < ids.length; offset += 200) {
      if (shouldStop()) return failure('unavailable');
      const requested = ids.slice(offset, offset + 200);
      const result = await this.request(
        () =>
          this.client.rpc('stock_operation_states', {
            p_tenant: this.tenantId,
            p_operations: [...requested],
            p_cursor: snapshot.cursor,
          }),
        operationStatesSchema,
      );
      if (!result.ok) return result;
      if (
        result.value.operations.length !== requested.length ||
        result.value.operations.some(
          (row, i) =>
            row.operationId !== requested[i] ||
            (row.operation !== undefined &&
              (row.operation.operationId !== row.operationId || row.operation.tenantId !== this.tenantId)),
        )
      )
        return failure('invalid-response');
      operations.push(...result.value.operations);
    }
    return success({ ...snapshot, operations });
  }
  async listEvidence(after?: string) {
    const result = await this.request(
      () => this.client.rpc('list_stock_evidence', { p_tenant: this.tenantId, p_after: after }),
      evidencePageSchema,
    );
    if (
      result.ok &&
      (result.value.evidence.some(
        (row, i) =>
          row.tenantId !== this.tenantId || row.evidenceId <= (result.value.evidence[i - 1]?.evidenceId ?? after ?? ''),
      ) ||
        (result.value.nextEvidenceId !== null &&
          result.value.nextEvidenceId !== result.value.evidence.at(-1)?.evidenceId))
    )
      return failure('invalid-response');
    return result;
  }
  async getEvidence(evidenceId: string) {
    const result = await this.request(
      () => this.client.rpc('get_stock_evidence', { p_evidence: evidenceId }),
      evidenceSchema,
    );
    if (result.ok && (result.value.evidenceId !== evidenceId || result.value.tenantId !== this.tenantId))
      return failure('invalid-response');
    return result;
  }
  async decideEvidence(evidenceId: string, outcome: EvidenceOutcome) {
    const result = await this.request(
      () => this.client.rpc('decide_stock_evidence', { p_evidence: evidenceId, p_outcome: outcome }),
      evidenceDecisionSchema,
    );
    if (!result.ok) return result;
    return result.value.evidenceId === evidenceId && result.value.outcome === outcome
      ? success(undefined)
      : failure('invalid-response');
  }
}
