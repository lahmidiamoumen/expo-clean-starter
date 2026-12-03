import { useCallback, useMemo, useReducer, useSyncExternalStore } from 'react';
import type { StockRepository, StockState } from '..';
import type { StockItemView } from '../application/ports/StockRepository';
import { recordStockAdjustment } from '../application/use-cases/RecordStockAdjustment';
import type { WindowedListError, WindowedListSnapshot } from '../../../shared/domain/paging';

export type StockIntent =
  | { type: 'adjust'; itemId: string; delta: number; operationId: string }
  | { type: 'dismiss-quarantined'; operationId: string }
  | { type: 'retry-list' }
  | { type: 'load-more' };

type Feedback =
  { readonly kind: 'idle' } | { readonly kind: 'success' | 'warning' | 'error'; readonly message: string };
type FeedbackAction =
  | { type: 'adjustment-succeeded'; message: string; kind: 'success' | 'warning' }
  | { type: 'adjustment-failed'; error: string };

function reduceFeedback(state: Feedback, action: FeedbackAction): Feedback {
  switch (action.type) {
    case 'adjustment-succeeded':
      return { kind: action.kind, message: action.message };
    case 'adjustment-failed':
      return { kind: 'error', message: action.error };
  }
}

export type ListFooterState =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'error'; readonly error: WindowedListError }
  | { readonly kind: 'end' };

function selectListFooter(page: WindowedListSnapshot<StockItemView>): ListFooterState {
  if (page.error) return { kind: 'error', error: page.error };
  if (!page.hasMore && page.items.length > 0) return { kind: 'end' };
  return { kind: 'hidden' };
}

export function useStockViewModel(repository: StockRepository) {
  const subscribe = useCallback((callback: () => void) => repository.subscribe(callback), [repository]);
  const snapshot = useCallback(() => repository.snapshot(), [repository]);
  const state: StockState = useSyncExternalStore(subscribe, snapshot);
  const source = useMemo(() => repository.observeCatalog(''), [repository]);
  const subscribePage = useCallback((listener: () => void) => source.subscribe(listener), [source]);
  const snapshotPage = useCallback(() => source.getSnapshot(), [source]);
  const page = useSyncExternalStore(subscribePage, snapshotPage);
  const [feedback, reduce] = useReducer(reduceFeedback, { kind: 'idle' } as Feedback);

  const runAdjustment = useCallback(
    async (itemId: string, delta: number, operationId?: string) => {
      const result = await recordStockAdjustment(repository, itemId, delta, operationId);
      if (result.ok) {
        reduce({
          type: 'adjustment-succeeded',
          kind: result.value.warning ? 'warning' : 'success',
          message: result.value.warning ? 'Negative on-hand. Check this discrepancy.' : 'Saved on this device.',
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
              kind: 'warning',
              message: 'Dismissed locally. Record a new movement to retry; server evidence is retained.',
            });
          return;
        }
        case 'load-more':
          source.loadMore();
          return;
        case 'retry-list':
          source.retry();
          return;
      }
    },
    [repository, runAdjustment, source],
  );

  return {
    state: { ...state, items: page.items },
    page,
    listFooter: selectListFooter(page),
    error: feedback.kind === 'error' ? feedback.message : '',
    warning: feedback.kind === 'warning' || feedback.kind === 'success' ? feedback.message : '',
    feedbackKind: feedback.kind,
    dispatch,
    adjust: runAdjustment,
  };
}
