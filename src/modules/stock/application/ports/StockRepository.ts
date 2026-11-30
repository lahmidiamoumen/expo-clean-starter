import type { PagedSubscribable } from '../../../../shared/domain/paging';
import type { Result } from '../../../../shared/domain/Result';
import type { StockError } from '../../domain/errors';
export interface StockItemView {
  readonly itemId: string;
  readonly name: string;
  readonly onHand: number;
  readonly pending: number;
  readonly discrepancy: boolean;
}
export interface StockState {
  readonly page: number;
  readonly hasMore: boolean;
  readonly items: readonly StockItemView[];
  readonly pending: number;
  readonly quarantined: number;
  readonly quarantinedOperations?: readonly QuarantinedStockOperation[];
  readonly readOnly: boolean;
  readonly status: string;
}
export interface QuarantinedStockOperation {
  readonly operationId: string;
  readonly itemId: string;
  readonly delta: number;
  readonly reason: string;
  readonly canDismiss: boolean;
}
export interface StockAdjustmentRepository {
  item(itemId: string): { onHand: number; active: boolean } | undefined;
  record(itemId: string, delta: number, operationId?: string): Promise<Result<void, StockError>>;
}
export interface StockRepository extends StockAdjustmentRepository {
  observeCatalog?(query: string, options?: { pageSize?: number }): PagedSubscribable<StockItemView>;
  setPage(page: number): void;
  snapshot(): StockState;
  subscribe(listener: () => void): () => void;
  dismissQuarantined?(operationId: string): Promise<Result<void, StockError>>;
}
