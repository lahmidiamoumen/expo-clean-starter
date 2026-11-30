import { useCallback, useReducer, useSyncExternalStore } from 'react';
import type { StockRepository, StockState } from '..';
import { recordStockAdjustment } from '../application/use-cases/RecordStockAdjustment';

export type StockIntent =
  | { type: 'adjust'; itemId: string; delta: number; operationId: string }
  | { type: 'dismiss-quarantined'; operationId: string }
  | { type: 'load-more' }
  | { type: 'next-page' }
  | { type: 'previous-page' };

type Feedback = { error: string; warning: string };
type FeedbackAction = { type: 'adjustment-succeeded'; warning: string } | { type: 'adjustment-failed'; error: string };

function reduceFeedback(state: Feedback, action: FeedbackAction): Feedback {
  switch (action.type) {
    case 'adjustment-succeeded':
      return { error: '', warning: action.warning };
    case 'adjustment-failed':
      return { error: action.error, warning: '' };
  }
}

export function useStockViewModel(repository: StockRepository) {
  const subscribe = useCallback((callback: () => void) => repository.subscribe(callback), [repository]);
  const snapshot = useCallback(() => repository.snapshot(), [repository]);
  const state: StockState = useSyncExternalStore(subscribe, snapshot);
  const [feedback, reduce] = useReducer(reduceFeedback, { error: '', warning: '' });

  const runAdjustment = useCallback(
    async (itemId: string, delta: number, operationId?: string) => {
      const result = await recordStockAdjustment(repository, itemId, delta, operationId);
      if (result.ok) {
        reduce({
          type: 'adjustment-succeeded',
          warning: result.value.warning ? 'Negative on-hand. Check this discrepancy.' : 'Saved on this device.',
        });
      } else {
        reduce({ type: 'adjustment-failed', error: result.error });
      }
    },
    [repository],
  );

  const dispatch = useCallback(
    async (intent: StockIntent) => {
      switch (intent.type) {
        case 'adjust': {
          await runAdjustment(intent.itemId, intent.delta, intent.operationId);
          return;
        }
        case 'dismiss-quarantined': {
          const result = await repository.dismissQuarantined?.(intent.operationId);
          if (!result?.ok) reduce({ type: 'adjustment-failed', error: result?.error ?? 'operation-not-found' });
          else
            reduce({
              type: 'adjustment-succeeded',
              warning: 'Dismissed locally. Record a new movement to retry; server evidence is retained.',
            });
          return;
        }
        case 'load-more':
          repository.loadMore?.();
          return;
        case 'next-page':
          repository.setPage(state.page + 1);
          return;
        case 'previous-page':
          repository.setPage(state.page - 1);
      }
    },
    [repository, runAdjustment, state.page],
  );

  return {
    state,
    error: feedback.error,
    warning: feedback.warning,
    dispatch,
    adjust: runAdjustment,
    nextPage: () => {
      void dispatch({ type: 'next-page' });
    },
    previousPage: () => {
      void dispatch({ type: 'previous-page' });
    },
  };
}
