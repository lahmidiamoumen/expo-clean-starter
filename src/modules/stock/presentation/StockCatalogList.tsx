import { useCallback, useSyncExternalStore } from 'react';
import { FlatList, Text } from 'react-native';
import type { StockRepository } from '..';
import { Action } from '../../../shared/ui/Action';
import { styles } from '../../../shared/ui/styles';

export function StockCatalogList({ stock, back }: { stock: StockRepository; back: () => void }) {
  const subscribe = useCallback((listener: () => void) => stock.subscribe(listener), [stock]);
  const snapshot = useCallback(() => stock.snapshot(), [stock]);
  const state = useSyncExternalStore(subscribe, snapshot);
  return (
    <FlatList
      data={state.items}
      onEndReached={() => stock.loadMore?.()}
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
          <Action label="Back to adjustments" run={back} />
        </>
      }
    />
  );
}
