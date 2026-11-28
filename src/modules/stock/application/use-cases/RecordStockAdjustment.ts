import type { StockRepository } from '../ports/StockRepository';
import { stockAdjustmentPolicy } from '../../domain/StockAdjustmentPolicy';
import { failure, success } from '../../../../shared/domain/Result';
/** Repository guarantees durable local commit before returning success. */
export async function recordStockAdjustment(repository: StockRepository, itemId: string, delta: number) {
  const item = repository.item(itemId);
  if (!item?.active) return failure('unknown-item');
  const decision = stockAdjustmentPolicy(delta, item.onHand);
  if (!decision.ok) return decision;
  const saved = await repository.record(itemId, delta);
  return saved.ok ? success(decision.value) : saved;
}
