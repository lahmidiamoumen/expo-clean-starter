import { Action } from '../../../shared/ui/button';
import { Banner } from '../../../shared/ui/feedback';
import { UIText } from '../../../shared/ui/theme';
import type { ListFooterState } from './useStockViewModel';

export function StockPagingFooter({ state, retry }: { state: ListFooterState; retry: () => void }) {
  if (state.kind === 'error')
    return (
      <>
        <Banner message={state.error.message} tone="error" />
        {state.error.retryable ? <Action label="Retry loading items" variant="secondary" run={retry} /> : null}
      </>
    );
  if (state.kind === 'end') return <UIText variant="caption">End of list</UIText>;
  return null;
}
