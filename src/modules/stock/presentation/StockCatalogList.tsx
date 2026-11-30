import { useStockViewModel } from './useStockViewModel';
import { FlatList, Text } from 'react-native';
import type { StockRepository } from '..';
import { Action } from '../../../shared/ui/Action';
import { styles } from '../../../shared/ui/styles';
import { StockPagingFooter } from './StockPagingFooter';

export function StockCatalogList({ stock, back }: { stock: StockRepository; back: () => void }) {
  const { state, dispatch, listFooter } = useStockViewModel(stock, true);
  return (
    <FlatList
      testID="catalog-list"
      data={state.items}
      onEndReached={() => void dispatch({ type: 'load-more' })}
      onEndReachedThreshold={0.5}
      keyExtractor={(item) => item.itemId}
      ListHeaderComponent={
        <>
          <Text style={styles.heading}>Catalog</Text>
          <Text style={styles.description}>Read-only local view · {state.status}</Text>
        </>
      }
      renderItem={({ item }) => (
        <Text style={styles.row}>
          {item.name} · {item.onHand} on hand
        </Text>
      )}
      ListFooterComponent={
        <>
          <StockPagingFooter state={listFooter} retry={() => void dispatch({ type: 'retry-list' })} />
          <Action label="Back to adjustments" run={back} />
        </>
      }
    />
  );
}
