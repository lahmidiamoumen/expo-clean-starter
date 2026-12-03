import { useState } from 'react';
import { FlatList, ScrollView } from 'react-native';
import type { EvidenceReviewRepository, EvidenceOutcome, StockEvidence } from '..';
import { Action } from '../../../shared/ui/button';
import { UIText } from '../../../shared/ui/theme';
import { useEvidenceReviewViewModel } from './useEvidenceReviewViewModel';

export function EvidenceReviewScreen({
  repository,
  leave,
  openEvidenceDetail,
}: {
  repository: EvidenceReviewRepository;
  leave: () => void;
  openEvidenceDetail?: (evidenceId: string) => void;
}) {
  const vm = useEvidenceReviewViewModel(repository);
  const [confirm, setConfirm] = useState<EvidenceOutcome | null>(null);
  return (
    <>
      <UIText variant="heading">Review recorded movements</UIText>
      {vm.busy && <UIText tone="secondary">Loading review…</UIText>}
      {vm.error && (
        <UIText accessibilityRole="alert" tone="danger">
          {vm.error}
        </UIText>
      )}
      {vm.selected ? (
        <SelectedEvidenceReview vm={vm} confirm={confirm} setConfirm={setConfirm} />
      ) : (
        <EvidenceList vm={vm} openEvidenceDetail={openEvidenceDetail} />
      )}
      <Action label="Back to inventory" disabled={vm.busy} run={leave} />
    </>
  );
}

function SelectedEvidenceReview({
  vm,
  confirm,
  setConfirm,
}: {
  vm: ReturnType<typeof useEvidenceReviewViewModel>;
  confirm: EvidenceOutcome | null;
  setConfirm: (value: EvidenceOutcome | null) => void;
}) {
  if (!vm.selected) return null;
  return (
    <EvidenceDetails
      evidence={vm.selected}
      vm={vm}
      confirm={confirm}
      setConfirm={setConfirm}
      back={() => {
        setConfirm(null);
        vm.clearSelection();
      }}
      backLabel="Back to review list"
    />
  );
}

function EvidenceDetails({
  evidence,
  vm,
  confirm,
  setConfirm,
  back,
  backLabel,
}: {
  evidence: StockEvidence;
  vm: ReturnType<typeof useEvidenceReviewViewModel>;
  confirm: EvidenceOutcome | null;
  setConfirm: (value: EvidenceOutcome | null) => void;
  back: () => void;
  backLabel: string;
}) {
  return (
    <ScrollView>
      <UIText>Item: {evidence.itemName ?? evidence.itemId}</UIText>
      <UIText>Item reference: {evidence.itemId}</UIText>
      <UIText>Quantity change: {evidence.delta}</UIText>
      <UIText>Recorded: {new Date(evidence.recordedAt).toLocaleString()}</UIText>
      <UIText>Recorded by: {evidence.actorId}</UIText>
      <UIText>Reason: {evidence.reason}</UIText>
      <UIText>Evidence: {evidence.evidenceId}</UIText>
      <UIText>
        Decisions are final. Approval records this original movement without changing its author or payload.
      </UIText>
      {vm.error ? (
        <UIText accessibilityRole="alert" tone="danger">
          {vm.error}
        </UIText>
      ) : null}
      {confirm ? (
        <>
          <Action
            label={confirm === 'approved' ? 'Confirm approval' : 'Confirm rejection'}
            disabled={vm.busy}
            run={() =>
              void vm.decide(confirm).then((saved) => {
                setConfirm(null);
                if (saved) back();
              })
            }
          />
          <Action label="Cancel decision" disabled={vm.busy} run={() => setConfirm(null)} />
        </>
      ) : (
        <>
          <Action label="Approve recorded movement" disabled={vm.busy} run={() => setConfirm('approved')} />
          <Action label="Reject recorded movement" disabled={vm.busy} run={() => setConfirm('rejected')} />
        </>
      )}
      <Action label={backLabel} disabled={vm.busy} run={back} />
    </ScrollView>
  );
}

function EvidenceList({
  vm,
  openEvidenceDetail,
}: {
  vm: ReturnType<typeof useEvidenceReviewViewModel>;
  openEvidenceDetail?: (evidenceId: string) => void;
}) {
  return (
    <>
      {!vm.busy && !vm.error && vm.page.evidence.length === 0 && <UIText>No movements need review.</UIText>}
      <FlatList
        data={vm.page.evidence}
        keyExtractor={(row) => row.evidenceId}
        renderItem={({ item: row }) => (
          <Action
            label={'Review ' + String(row.delta) + ' · ' + (row.itemName ?? row.itemId)}
            disabled={vm.busy}
            run={() => (openEvidenceDetail ? openEvidenceDetail(row.evidenceId) : void vm.select(row.evidenceId))}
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

export function EvidenceDetailScreen({
  repository,
  evidenceId,
  back,
}: {
  repository: EvidenceReviewRepository;
  evidenceId: string;
  back: () => void;
}) {
  const vm = useEvidenceReviewViewModel(repository, evidenceId);
  const [confirm, setConfirm] = useState<EvidenceOutcome | null>(null);

  let lookupMessage = 'Unable to load evidence. Try again.';
  if (vm.error === 'Sign in again to review movements.') lookupMessage = vm.error;
  if (vm.error === 'Only workspace owners can review these movements.') lookupMessage = 'Evidence unavailable';

  if (!vm.selected)
    return (
      <ScrollView>
        {vm.error ? (
          <UIText accessibilityRole="alert" tone="danger">
            {lookupMessage}
          </UIText>
        ) : (
          <UIText tone="secondary">Loading evidence…</UIText>
        )}
        {vm.error && vm.error !== 'Only workspace owners can review these movements.' ? (
          <Action label="Retry" run={() => void vm.select(evidenceId)} />
        ) : null}
        <Action label="Back" run={back} />
      </ScrollView>
    );
  return (
    <>
      <UIText variant="heading">Evidence detail</UIText>
      <EvidenceDetails
        evidence={vm.selected}
        vm={vm}
        confirm={confirm}
        setConfirm={setConfirm}
        back={back}
        backLabel="Back"
      />
    </>
  );
}
