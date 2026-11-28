import { useState } from 'react';
import { FlatList, ScrollView, Text } from 'react-native';
import type { EvidenceReviewRepository, EvidenceOutcome } from '..';
import { Action } from '../../../shared/ui/Action';
import { styles } from '../../../shared/ui/styles';
import { useEvidenceReviewViewModel } from './useEvidenceReviewViewModel';

export function EvidenceReviewScreen({
  repository,
  leave,
}: {
  repository: EvidenceReviewRepository;
  leave: () => void;
}) {
  const vm = useEvidenceReviewViewModel(repository);
  const [confirm, setConfirm] = useState<EvidenceOutcome | null>(null);
  return (
    <>
      <Text style={styles.heading}>Review recorded movements</Text>
      {vm.busy && <Text>Loading review…</Text>}
      {vm.error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {vm.error}
        </Text>
      )}
      {vm.selected ? (
        <ScrollView>
          <Text>Item: {vm.selected.itemName ?? vm.selected.itemId}</Text>
          <Text>Item reference: {vm.selected.itemId}</Text>
          <Text>Quantity change: {vm.selected.delta}</Text>
          <Text>Recorded: {new Date(vm.selected.recordedAt).toLocaleString()}</Text>
          <Text>Recorded by: {vm.selected.actorId}</Text>
          <Text>Reason: {vm.selected.reason}</Text>
          <Text>Evidence: {vm.selected.evidenceId}</Text>
          <Text>
            Decisions are final. Approval records this original movement without changing its author or payload.
          </Text>
          {confirm ? (
            <>
              <Action
                label={confirm === 'approved' ? 'Confirm approval' : 'Confirm rejection'}
                disabled={vm.busy}
                run={() => {
                  void vm.decide(confirm).then(() => {
                    setConfirm(null);
                  });
                }}
              />
              <Action label="Cancel decision" disabled={vm.busy} run={() => setConfirm(null)} />
            </>
          ) : (
            <>
              <Action label="Approve recorded movement" disabled={vm.busy} run={() => setConfirm('approved')} />
              <Action label="Reject recorded movement" disabled={vm.busy} run={() => setConfirm('rejected')} />
            </>
          )}
          <Action
            label="Back to review list"
            disabled={vm.busy}
            run={() => {
              setConfirm(null);
              vm.clearSelection();
            }}
          />
        </ScrollView>
      ) : (
        <EvidenceList vm={vm} />
      )}
      <Action label="Back to inventory" disabled={vm.busy} run={leave} />
    </>
  );
}

function EvidenceList({ vm }: { vm: ReturnType<typeof useEvidenceReviewViewModel> }) {
  return (
    <>
      {!vm.busy && !vm.error && vm.page.evidence.length === 0 && <Text>No movements need review.</Text>}
      <FlatList
        data={vm.page.evidence}
        keyExtractor={(row) => row.evidenceId}
        renderItem={({ item: row }) => (
          <Action
            label={'Review ' + String(row.delta) + ' · ' + (row.itemName ?? row.itemId)}
            disabled={vm.busy}
            run={() => void vm.select(row.evidenceId)}
          />
        )}
      />
      {vm.page.nextEvidenceId && (
        <Action
          label="More movements"
          disabled={vm.busy}
          run={() => void vm.load(vm.page.nextEvidenceId ?? undefined)}
        />
      )}
      <Action label="Refresh reviews" disabled={vm.busy} run={() => void vm.load()} />
    </>
  );
}
