import type { StockAdjustment } from './StockAdjustment';
export type EvidenceOutcome = 'approved' | 'rejected';
export interface StockEvidence extends StockAdjustment {
  evidenceId: string;
  itemName?: string | null;
  reason: 'revoked' | 'id-reused' | 'invalid-operation';
  submittedAt: string;
  outcome: EvidenceOutcome | null;
  reviewerId: string | null;
  decidedAt: string | null;
}
