import type { Result } from '../../../../shared/domain/Result';
import type { StockEvidence, EvidenceOutcome } from '../../domain/StockEvidence';
import type { SyncError } from '../../domain/errors';
export interface EvidencePage {
  evidence: StockEvidence[];
  nextEvidenceId: string | null;
  serverTime: number;
}
export interface EvidenceReviewRepository {
  listEvidence(after?: string): Promise<Result<EvidencePage, SyncError>>;
  getEvidence(evidenceId: string): Promise<Result<StockEvidence, SyncError>>;
  decideEvidence(evidenceId: string, outcome: EvidenceOutcome): Promise<Result<void, SyncError>>;
}
