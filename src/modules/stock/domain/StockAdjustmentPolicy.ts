import type { StockItem } from './StockItem';
import { failure, success } from '../../../shared/domain/Result';
export function stockAdjustmentPolicy(delta: number, onHand: StockItem['onHand']) {
  if (!Number.isSafeInteger(delta) || delta === 0 || Math.abs(delta) > 1000000) return failure('invalid-adjustment');
  return success({ warning: onHand + delta < 0 ? ('negative-stock' as const) : null });
}
