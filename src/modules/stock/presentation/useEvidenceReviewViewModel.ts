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
      if (result.error === 'access-denied') setError('Only workspace owners can review these movements.');
      else if (result.error === 'session-expired') setError('Sign in again to review movements.');
      else setError('Unable to complete the review. Try again.');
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

export function useEvidenceReviewViewModel(repository: EvidenceReviewRepository, initialEvidenceId?: string) {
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
  const select = useCallback(
    (id: string) => execute(() => repository.getEvidence(id), setSelected),
    [execute, repository],
  );
  useEffect(() => {
    if (initialEvidenceId) void select(initialEvidenceId);
    else void load();
  }, [initialEvidenceId, load, select]);
  async function decide(outcome: EvidenceOutcome) {
    if (!selected) return false;
    const saved = await execute(
      () => decideStockEvidence(repository, selected.evidenceId, outcome),
      () => {
        if (!initialEvidenceId) setSelected(null);
      },
    );
    if (saved && !initialEvidenceId) await load();
    return saved;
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
