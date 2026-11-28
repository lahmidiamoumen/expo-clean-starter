import { FlatList, Text, View } from 'react-native';
import { useState } from 'react';
import type { StockRepository, EvidenceReviewRepository } from '..';
import { EvidenceReviewScreen } from './EvidenceReviewScreen';
import { useStockViewModel } from './useStockViewModel';
import { Action } from '../../../shared/ui/Action';
import { styles } from '../../../shared/ui/styles';
interface Props {
  stock: StockRepository;
  sync: () => Promise<void>;
  review: () => Promise<void>;
  leave: () => void;
  switchWorkspace: () => void;
  evidenceReview?: EvidenceReviewRepository;
}
export function StockScreen({ stock, sync, review, leave, switchWorkspace, evidenceReview }: Props) {
  const vm = useStockViewModel(stock);
  const [reviewing, setReviewing] = useState(false);
  if (reviewing && evidenceReview)
    return (
      <EvidenceReviewScreen
        repository={evidenceReview}
        leave={() => {
          setReviewing(false);
        }}
      />
    );
  return (
    <FlatList
      data={vm.state.items}
      keyExtractor={(item) => item.itemId}
      ListHeaderComponent={
        <>
          <Text style={styles.heading}>Inventory example</Text>
          <Text style={styles.description}>
            {vm.state.status} · {vm.state.pending} pending · {vm.state.quarantined} for review
          </Text>
          {vm.state.readOnly && <Text>Read-only. Reconnect and verify your membership to record movements.</Text>}
          {vm.state.status === 'session-expired' && <Action label="Sign in again" run={leave} />}
          {vm.error && (
            <Text accessibilityRole="alert" style={styles.error}>
              {vm.error}
            </Text>
          )}
          {vm.warning && <Text>{vm.warning}</Text>}
          {vm.state.items.length === 0 && (
            <Text>Your catalog is empty. Sync after the server catalog is configured.</Text>
          )}
        </>
      }
      renderItem={({ item }) => <StockRow item={item} readOnly={vm.state.readOnly} adjust={vm.adjust} />}
      ListFooterComponent={
        <>
          {vm.state.page > 0 && <Action label="Previous page" run={vm.previousPage} />}
          {vm.state.hasMore && <Action label="Next page" run={vm.nextPage} />}
          <Action label="Sync now" run={() => void sync()} />
          {evidenceReview && <Action label="Review recorded movements" run={() => setReviewing(true)} />}
          {vm.state.quarantined > 0 && <Action label="Share evidence references" run={() => void review()} />}
          <Action label="Change workspace" run={switchWorkspace} />
          <Action label="Sign out" run={leave} />
        </>
      }
    />
  );
}

type StockViewModel = ReturnType<typeof useStockViewModel>;
function StockRow({
  item,
  readOnly,
  adjust,
}: {
  item: StockViewModel['state']['items'][number];
  readOnly: boolean;
  adjust: StockViewModel['adjust'];
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.row}>
        {item.name} · {item.onHand} on hand · {item.pending} pending
      </Text>
      {item.discrepancy && <Text style={styles.error}>Stock discrepancy</Text>}
      <Action label={'Receive one ' + item.name} disabled={readOnly} run={() => void adjust(item.itemId, 1)} />
      <Action label={'Record one used ' + item.name} disabled={readOnly} run={() => void adjust(item.itemId, -1)} />
    </View>
  );
}
