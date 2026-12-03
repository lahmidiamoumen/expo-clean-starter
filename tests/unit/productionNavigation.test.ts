import { createElement } from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { EvidenceDetailScreen } from '../../src/modules/stock/ui';
import type { EvidenceReviewRepository, StockEvidence } from '../../src/modules/stock';
import { success } from '../../src/shared/domain/Result';

const evidence: StockEvidence = {
  evidenceId: '40000000-0000-4000-8000-000000000001',
  operationId: '40000000-0000-4000-8000-000000000002',
  tenantId: 'tenant-a',
  actorId: 'user-a',
  itemId: 'item-a',
  itemName: 'Sample item',
  delta: 3,
  reason: 'invalid-operation',
  recordedAt: 1796292000000,
  submittedAt: '2026-12-03T10:00:00.000Z',
  outcome: null,
  reviewerId: null,
  decidedAt: null,
};

it('loads evidence in its workspace-bound detail view and returns through Back', async () => {
  const getEvidence = jest.fn().mockResolvedValue(success(evidence));
  const repository = {
    listEvidence: jest.fn().mockResolvedValue(success({ evidence: [], nextEvidenceId: null, serverTime: 0 })),
    getEvidence,
    decideEvidence: jest.fn().mockResolvedValue(success(undefined)),
  } satisfies EvidenceReviewRepository;
  const back = jest.fn();
  const screen = await render(
    createElement(EvidenceDetailScreen, { repository, evidenceId: evidence.evidenceId, back }),
  );

  await waitFor(() => expect(getEvidence).toHaveBeenCalledWith(evidence.evidenceId));
  expect(await screen.findByText('Item: Sample item')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(back).toHaveBeenCalledTimes(1);
});

it('uses the same evidence-unavailable result for a denied lookup', async () => {
  const repository = {
    listEvidence: jest.fn().mockResolvedValue(success({ evidence: [], nextEvidenceId: null, serverTime: 0 })),
    getEvidence: jest.fn().mockResolvedValue({ ok: false, error: 'access-denied' }),
    decideEvidence: jest.fn().mockResolvedValue(success(undefined)),
  } satisfies EvidenceReviewRepository;
  const screen = await render(
    createElement(EvidenceDetailScreen, { repository, evidenceId: evidence.evidenceId, back: jest.fn() }),
  );

  expect(await screen.findByText('Evidence unavailable')).toBeTruthy();
  expect(screen.queryByText('Only workspace owners can review these movements.')).toBeNull();
});
