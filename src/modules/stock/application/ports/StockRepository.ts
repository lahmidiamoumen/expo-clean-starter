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
  readonly readOnly: boolean;
  readonly status: string;
}
export interface StockRepository {
  setPage(page: number): void;
  snapshot(): StockState;
  subscribe(listener: () => void): () => void;
  item(itemId: string): { onHand: number; active: boolean } | undefined;
  record(itemId: string, delta: number): Promise<Result<void, StockError>>;
}
