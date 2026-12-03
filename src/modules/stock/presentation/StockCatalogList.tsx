import { useStockViewModel } from './useStockViewModel';
import { FlatList } from 'react-native';
import type { StockRepository } from '..';
import { Action } from '../../../shared/ui/button';
import { StockPagingFooter } from './StockPagingFooter';
import { EmptyState } from '../../../shared/ui/feedback';
import { ListRow } from '../../../shared/ui/row';
import { UIText } from '../../../shared/ui/theme';

export function StockCatalogList({ stock, back }: { stock: StockRepository; back: () => void }) {
  const { state, page, dispatch, listFooter } = useStockViewModel(stock);
  return (
    <FlatList
      testID="catalog-list"
      data={state.items}
      onEndReached={() => void dispatch({ type: 'load-more' })}
      onEndReachedThreshold={0.5}
      keyExtractor={(item) => item.itemId}
      ListHeaderComponent={
        <>
          <UIText variant="title">Catalog</UIText>
          <UIText variant="body" tone="secondary">
            Read-only local view · {state.status}
          </UIText>
        </>
      }
      ListEmptyComponent={
        state.items.length === 0 && !page.error ? <EmptyState title="No catalog items." /> : undefined
      }
      renderItem={({ item }) => <ListRow title={`${item.name} · ${String(item.onHand)} on hand`} />}
      ListFooterComponent={
        <>
          <StockPagingFooter state={listFooter} retry={() => void dispatch({ type: 'retry-list' })} />
          <Action label="Back to adjustments" run={back} />
        </>
      }
    />
  );
}
