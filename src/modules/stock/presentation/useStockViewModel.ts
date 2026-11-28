import { useCallback, useState, useSyncExternalStore } from 'react';
import type { StockRepository, StockState } from '..';
import { recordStockAdjustment } from '../application/use-cases/RecordStockAdjustment';
export function useStockViewModel(repository: StockRepository) {
  const subscribe = useCallback((callback: () => void) => repository.subscribe(callback), [repository]);
  const snapshot = useCallback(() => repository.snapshot(), [repository]);
  const state: StockState = useSyncExternalStore(subscribe, snapshot);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  async function adjust(itemId: string, delta: number) {
    const result = await recordStockAdjustment(repository, itemId, delta);
    if (result.ok) {
      setError('');
      setWarning(result.value.warning ? 'Negative on-hand. Check this discrepancy.' : 'Saved on this device.');
    } else setError(result.error);
  }
  return {
    state,
    error,
    warning,
    adjust,
    nextPage: () => repository.setPage(state.page + 1),
    previousPage: () => repository.setPage(state.page - 1),
  };
}
