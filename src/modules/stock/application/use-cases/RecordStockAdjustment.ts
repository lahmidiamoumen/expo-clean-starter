import type { StockAdjustmentRepository, StockRepository } from '../ports/StockRepository';
import { stockAdjustmentPolicy } from '../../domain/StockAdjustmentPolicy';
import { failure, success, type Result } from '../../../../shared/domain/Result';
import type { StockError } from '../../domain/errors';
type RecordStockAdjustmentResult = Result<{ warning: 'negative-stock' | null }, StockError>;
/** Repository guarantees durable local commit before returning success. */
export async function recordStockAdjustment(
  repository: StockAdjustmentRepository & Partial<StockRepository>,
  itemId: string,
  delta: number,
  operationId?: string,
): Promise<RecordStockAdjustmentResult> {
  const item = repository.item(itemId);
  if (!item?.active) return failure('unknown-item');
  const decision = stockAdjustmentPolicy(delta, item.onHand);
  if (!decision.ok) return decision;
  const saved =
    operationId === undefined
      ? await repository.record(itemId, delta)
      : await repository.record(itemId, delta, operationId);
  return saved.ok ? success(decision.value) : saved;
}
