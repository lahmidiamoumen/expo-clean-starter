import { useCallback, useEffect, useRef, useState } from 'react';
import type { EvidencePage, EvidenceReviewRepository, StockEvidence, EvidenceOutcome } from '..';
import type { Result } from '../../../shared/domain/Result';
import type { SyncError } from '../domain/errors';
import { decideStockEvidence } from '../application/use-cases/DecideStockEvidence';

function useReviewAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const working = useRef(false),
    live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const execute = useCallback(async <T>(work: () => Promise<Result<T, SyncError>>, accept: (value: T) => void) => {
    if (working.current) return false;
    working.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await work();
      if (!live.current) return false;
      if (result.ok) {
        accept(result.value);
        return true;
      }
      setError(
        result.error === 'access-denied'
          ? 'Only workspace owners can review these movements.'
          : result.error === 'session-expired'
            ? 'Sign in again to review movements.'
            : 'Unable to complete the review. Try again.',
      );
    } catch {
      if (live.current) setError('Unable to complete the review. Try again.');
    } finally {
      working.current = false;
      if (live.current) setBusy(false);
    }
    return false;
  }, []);
  return { execute, busy, error };
}

export function useEvidenceReviewViewModel(repository: EvidenceReviewRepository) {
  const [page, setPage] = useState<EvidencePage>({ evidence: [], nextEvidenceId: null, serverTime: 0 });
  const [selected, setSelected] = useState<StockEvidence | null>(null);
  const { execute, busy, error } = useReviewAction();
  const load = useCallback(
    (after?: string) =>
      execute(
        () => repository.listEvidence(after),
        (value) => {
          setPage((previous) => (after ? { ...value, evidence: [...previous.evidence, ...value.evidence] } : value));
        },
      ),
    [execute, repository],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const select = (id: string) => execute(() => repository.getEvidence(id), setSelected);
  async function decide(outcome: EvidenceOutcome) {
    if (!selected) return;
    if (
      await execute(
        () => decideStockEvidence(repository, selected.evidenceId, outcome),
        () => {
          setSelected(null);
        },
      )
    )
      await load();
  }
  return {
    page,
    selected,
    busy,
    error,
    load,
    select,
    decide,
    clearSelection: () => {
      setSelected(null);
    },
  };
}
