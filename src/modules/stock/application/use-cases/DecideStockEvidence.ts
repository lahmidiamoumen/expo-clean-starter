import type { EvidenceReviewRepository } from '../ports/EvidenceReviewRepository';
import type { EvidenceOutcome } from '../../domain/StockEvidence';
import { failure } from '../../../../shared/domain/Result';
export async function decideStockEvidence(
  repository: EvidenceReviewRepository,
  evidenceId: string,
  outcome: EvidenceOutcome,
) {
  const evidence = await repository.getEvidence(evidenceId);
  if (!evidence.ok) return evidence;
  if (evidence.value.outcome !== null && evidence.value.outcome !== outcome) return failure('invalid-operation');
  return repository.decideEvidence(evidenceId, outcome);
}
