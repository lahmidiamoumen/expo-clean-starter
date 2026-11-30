import { Text } from 'react-native';
import { Action } from '../../../shared/ui/Action';
import type { ListFooterState } from './useStockViewModel';

export function StockPagingFooter({ state, retry }: { state: ListFooterState; retry: () => void }) {
  if (state.kind === 'loading') return <Text accessibilityRole="progressbar">Loading more items…</Text>;
  if (state.kind === 'error') {
    return (
      <>
        <Text accessibilityRole="alert">{state.error.message}</Text>
        {state.error.retryable && <Action label="Retry loading items" run={retry} />}
      </>
    );
  }
  if (state.kind === 'end') return <Text>End of list</Text>;
  return null;
}
