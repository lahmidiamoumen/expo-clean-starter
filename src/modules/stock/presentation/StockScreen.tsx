import { randomUUID } from 'expo-crypto';
import { useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import type { EvidenceReviewRepository, StockRepository } from '..';
import { Action } from '../../../shared/ui/Action';
import { styles } from '../../../shared/ui/styles';
import { EvidenceReviewScreen } from './EvidenceReviewScreen';
import { StockCatalogList } from './StockCatalogList';
import { useStockViewModel, type StockIntent } from './useStockViewModel';

interface Props {
  stock: StockRepository;
  sync: () => Promise<void>;
  review: () => Promise<void>;
  leave: () => void;
  switchWorkspace: () => void;
  evidenceReview?: EvidenceReviewRepository;
}

type ScreenMode = 'adjustments' | 'catalog' | 'evidence';

export function StockScreen(props: Props) {
  const [mode, setMode] = useState<ScreenMode>('adjustments');
  const [adjustmentPage, setAdjustmentPage] = useState(0);
  if (mode === 'catalog')
    return (
      <StockCatalogList
        stock={props.stock}
        back={() => {
          props.stock.setPage(adjustmentPage);
          setMode('adjustments');
        }}
      />
    );
  if (mode === 'evidence' && props.evidenceReview)
    return <EvidenceReviewScreen repository={props.evidenceReview} leave={() => setMode('adjustments')} />;
  return (
    <StockAdjustments
      {...props}
      openCatalog={() => {
        setAdjustmentPage(props.stock.snapshot().page);
        props.stock.setPage(0);
        setMode('catalog');
      }}
      openEvidence={() => setMode('evidence')}
    />
  );
}

function StockAdjustments({
  stock,
  sync,
  review,
  leave,
  switchWorkspace,
  evidenceReview,
  openCatalog,
  openEvidence,
}: Props & { openCatalog: () => void; openEvidence: () => void }) {
  const vm = useStockViewModel(stock);
  return (
    <FlatList
      data={vm.state.items}
      onEndReached={() => void vm.dispatch({ type: 'load-more' })}
      onEndReachedThreshold={0.5}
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
      renderItem={({ item }) => <StockRow item={item} readOnly={vm.state.readOnly} dispatch={vm.dispatch} />}
      ListFooterComponent={
        <>
          <Action label="Sync now" run={() => void sync()} />
          <Action label="Read-only catalog" run={openCatalog} />
          <QuarantinedOperations operations={vm.state.quarantinedOperations ?? []} dispatch={vm.dispatch} />
          {evidenceReview && <Action label="Review recorded movements" run={openEvidence} />}
          {vm.state.quarantined > 0 && <Action label="Share evidence references" run={() => void review()} />}
          <Action label="Change workspace" run={switchWorkspace} />
          <Action label="Sign out" run={leave} />
        </>
      }
    />
  );
}

function QuarantinedOperations({
  operations,
  dispatch,
}: {
  operations: NonNullable<StockViewModel['state']['quarantinedOperations']>;
  dispatch: (intent: StockIntent) => Promise<void>;
}) {
  return operations.map((operation) => (
    <View key={operation.operationId} style={{ gap: 8 }}>
      <Text style={styles.error}>
        {operation.itemId} · {operation.delta} · {operation.reason}
      </Text>
      {operation.canDismiss ? (
        <Action
          label="Dismiss movement"
          run={() => void dispatch({ type: 'dismiss-quarantined', operationId: operation.operationId })}
        />
      ) : (
        <Text>Waiting for server evidence before this can be dismissed.</Text>
      )}
    </View>
  ));
}

type StockViewModel = ReturnType<typeof useStockViewModel>;
function StockRow({
  item,
  readOnly,
  dispatch,
}: {
  item: StockViewModel['state']['items'][number];
  readOnly: boolean;
  dispatch: (intent: StockIntent) => Promise<void>;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.row}>
        {item.name} · {item.onHand} on hand · {item.pending} pending
      </Text>
      {item.discrepancy && <Text style={styles.error}>Stock discrepancy</Text>}
      <Action
        label={'Receive one ' + item.name}
        disabled={readOnly}
        run={() => void dispatch({ type: 'adjust', itemId: item.itemId, delta: 1, operationId: randomUUID() })}
      />
      <Action
        label={'Record one used ' + item.name}
        disabled={readOnly}
        run={() => void dispatch({ type: 'adjust', itemId: item.itemId, delta: -1, operationId: randomUUID() })}
      />
    </View>
  );
}
