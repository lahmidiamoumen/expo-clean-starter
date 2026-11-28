import { randomUUID } from 'node:crypto';
import { stockFixture, tenantId, actorId, itemId } from '../support/stock';
import { evidenceReviewContract } from '../contracts/evidenceReview.contract';
evidenceReviewContract('in-memory owner review contract', () => {
  const f = stockFixture();
  f.close();
  return Promise.resolve({
    source: f.source,
    operation: { operationId: randomUUID(), tenantId, actorId, itemId, delta: -2, recordedAt: Date.now() },
  });
});
