import { useCallback, useMemo, useReducer, useSyncExternalStore } from 'react';
import type { StockRepository, StockState } from '..';
import { recordStockAdjustment } from '../application/use-cases/RecordStockAdjustment';
import type { PagedError, PagedSnapshot } from '../../../shared/domain/paging';

export type StockIntent =
  | { type: 'adjust'; itemId: string; delta: number; operationId: string }
  | { type: 'dismiss-quarantined'; operationId: string }
  | { type: 'retry-list' }
  | { type: 'load-more' };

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

const emptyPage: PagedSnapshot<StockState['items'][number]> = {
  items: [],
  hasMoreLocal: false,
  source: { status: 'idle' },
  mediator: { status: 'complete' },
};

export type ListFooterState =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly error: PagedError }
  | { readonly kind: 'end' };

function selectListFooter(page: PagedSnapshot<StockState['items'][number]>): ListFooterState {
  if (page.mediator.status === 'loading') return { kind: 'loading' };
  if (page.source.status === 'error') return { kind: 'error', error: page.source.error };
  if (page.mediator.status === 'error') return { kind: 'error', error: page.mediator.error };
  if (!page.hasMoreLocal && page.mediator.status === 'complete' && page.items.length > 0) return { kind: 'end' };
  return { kind: 'hidden' };
}

export function useStockViewModel(repository: StockRepository, paging = false) {
  const subscribe = useCallback((callback: () => void) => repository.subscribe(callback), [repository]);
  const snapshot = useCallback(() => repository.snapshot(), [repository]);
  const state: StockState = useSyncExternalStore(subscribe, snapshot);
  const source = useMemo(() => (paging ? repository.observeCatalog?.('') : undefined), [paging, repository]);
  const subscribePage = useCallback((listener: () => void) => source?.subscribe(listener) ?? (() => {}), [source]);
  const snapshotPage = useCallback(() => source?.getSnapshot() ?? emptyPage, [source]);
  const page = useSyncExternalStore(subscribePage, snapshotPage);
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
          source?.loadMore();
          return;
        case 'retry-list':
          source?.retry();
          return;
      }
    },
    [repository, runAdjustment, source],
  );

  return {
    state: paging ? { ...state, items: page.items } : state,
    page,
    listFooter: selectListFooter(page),
    error: feedback.error,
    warning: feedback.warning,
    dispatch,
    adjust: runAdjustment,
  };
}
